import "open-sse/index.js";
import { getProviderCredentials, markAccountUnavailable, clearAccountError, extractApiKey, isValidApiKey, } from "../services/auth.js";
import { handleAntigravityQuotaError, clearAntigravityStrikes } from "../services/antigravityQuota.js";
import { getSettings } from "@/lib/localDb";
import { getModelInfo, getComboModels } from "../services/model.js";
import { resolvePromptInjections, getInjectVariants } from "@/lib/db/repos/promptInjectRepo.js";
import { handleChatCore } from "open-sse/handlers/chatCore.js";
import { DEFAULT_HEADROOM_URL } from "@/lib/headroom/detect";
import { getTransform as getPxpipeTransform } from "@/lib/pxpipe/loader.js";
import { appendPxpipeEvent } from "@/lib/pxpipe/events.js";
import { errorResponse, unavailableResponse } from "open-sse/utils/error.js";
import { upstreamResponseHeaders } from "open-sse/utils/upstreamHeaders.js";
import { handleComboChat, handleFusionChat, detectRequiredCapabilities } from "open-sse/services/combo.js";
import { augmentModelsWithCapacityAdapter, withCapacityAdapterStripping, getActiveAdapterStrategy } from "open-sse/services/capacityAdapter.js";
import { handleBypassRequest } from "open-sse/utils/bypassHandler.js";
import { HTTP_STATUS } from "open-sse/config/runtimeConfig.js";
import { detectFormatByEndpoint } from "open-sse/translator/formats.js";
import { resolveSessionIdentity } from "open-sse/utils/sessionManager.js";
import * as log from "../utils/logger.js";
import { updateProviderCredentials, checkAndRefreshToken } from "../services/tokenRefresh.js";
import { getProjectIdForConnection } from "open-sse/services/projectId.js";
import { stripModelContextMarker } from "open-sse/utils/modelMarkers.js";
import { getKeyAccessContext, enforceKeyAccess, filterAdapterModels } from "../services/keyAccess.js";
import { resolveSmartChoice } from "../services/systemoneRouter.js";
import { updateRecentIpLogModel, getApiKeyByKey } from "@/lib/localDb";
import { extractRequestIp } from "@/lib/ipSecurity";
import { enforceApiKeyLimits } from "@/lib/keyLimitsEnforcer";
import { checkGlobalBudget } from "@/lib/budgetGuard";
import {
    getSecurityConfigCached,
    sanitizeErrorResponseIfNeeded,
    recordPromptThreat,
} from "@/lib/securityEngine";
import {
    detectPromptAttack,
    stripClientSystemMessages,
    ANTI_LEAK_GUARDRAIL_TEXT,
    wrapResponseWithLeakGuard,
} from "@/lib/promptGuard";
export async function handleChat(request, clientRawRequest = null, options = {}) {
    const isInternalDashboard = options?.skipApiKeyCheck === true;
    let body;
    try {
        body = await request.json();
    }
    catch {
        log.warn("CHAT", "Invalid JSON body");
        return errorResponse(HTTP_STATUS.BAD_REQUEST, "Invalid JSON body");
    }
    if (!clientRawRequest) {
        const url = new URL(request.url);
        clientRawRequest = {
            endpoint: url.pathname,
            body,
            headers: Object.fromEntries(request.headers.entries())
        };
    }
    const { model: modelStr, contextMarker } = stripModelContextMarker(body.model);
    if (contextMarker)
        body.model = modelStr;
    const session = resolveSessionIdentity({ headers: clientRawRequest?.headers, body });
    const sessionId = session?.sessionId || null;
    const authHeader = request.headers.get("Authorization");
    const apiKey = extractApiKey(request);
    if (authHeader && apiKey) {
        const masked = log.maskKey(apiKey);
        log.debug("AUTH", `API Key: ${masked}`);
    }
    else {
        log.debug("AUTH", isInternalDashboard ? "Dashboard playground session" : "No API key provided (local mode)");
    }
    const settings = await getSettings();
    if (!isInternalDashboard) {
        const budgetCheck = await checkGlobalBudget(settings);
        if (!budgetCheck.allowed) {
            log.warn("BUDGET", budgetCheck.reason);
            return errorResponse(HTTP_STATUS.RATE_LIMITED || 429, budgetCheck.reason);
        }
    }
    if (!isInternalDashboard && settings.requireApiKey) {
        if (!apiKey) {
            log.warn("AUTH", "Missing API key (requireApiKey=true)");
            return errorResponse(HTTP_STATUS.UNAUTHORIZED, "Missing API key");
        }
        const valid = await isValidApiKey(apiKey);
        if (!valid) {
            log.warn("AUTH", "Invalid API key (requireApiKey=true)");
            return errorResponse(HTTP_STATUS.UNAUTHORIZED, "Invalid API key");
        }
    }
    if (!modelStr) {
        log.warn("CHAT", "Missing model");
        return errorResponse(HTTP_STATUS.BAD_REQUEST, "Missing model");
    }
    const clientIp = extractRequestIp(request);
    updateRecentIpLogModel(clientIp, clientRawRequest?.endpoint || "", modelStr).catch(() => {});
    const keyLimitResult = isInternalDashboard
        ? { denied: null, release: () => {} }
        : await enforceApiKeyLimits(request, { countRequest: true });
    if (keyLimitResult.denied)
        return keyLimitResult.denied;
    const releaseKeySlot = keyLimitResult.release || (() => {});
    try {
        const keyAccess = isInternalDashboard ? null : await getKeyAccessContext(request);
        if (!isInternalDashboard) {
            const keyAccessDenied = await enforceKeyAccess(keyAccess, modelStr);
            if (keyAccessDenied)
                return keyAccessDenied;
        }
        const secCfg = isInternalDashboard ? null : await getSecurityConfigCached().catch(() => null);
        if (secCfg && secCfg.promptGuardMode && secCfg.promptGuardMode !== "off") {
            const attack = detectPromptAttack(body);
            if (attack.detected) {
                const isBlock = secCfg.promptGuardMode === "block";
                await recordPromptThreat({
                    request,
                    ip: clientIp,
                    category: "prompt_injection",
                    detail: `${attack.rule}: "${attack.matched}"`,
                    action: isBlock ? "blocked" : "logged",
                    apiKeyName: keyLimitResult.keyRecord?.name || null,
                });
                if (isBlock) {
                    log.warn("AUTH", `prompt-guard: blocked ${attack.rule} from ${clientIp}`);
                    return errorResponse(HTTP_STATUS.FORBIDDEN, "Request blocked by prompt security guard");
                }
            }
        }
        if (secCfg?.promptStripClientSystem) {
            body = stripClientSystemMessages(body);
        }
        const userAgent = request?.headers?.get("user-agent") || "";
        const bypassResponse = handleBypassRequest(body, modelStr, userAgent, !!settings.ccFilterNaming);
        if (bypassResponse)
            return bypassResponse.response || bypassResponse;
        const requiredCapabilities = detectRequiredCapabilities(body);
        let injectModelName = null;
        const variants = await getInjectVariants().catch(() => ({}));
        if (variants[modelStr] && variants[modelStr].enabled !== false) {
            injectModelName = modelStr;
            const v = variants[modelStr];
            body.model = v.model;
            if (typeof v.temperature === "number" && body.temperature === undefined) body.temperature = v.temperature;
            if (typeof v.top_p === "number" && body.top_p === undefined) body.top_p = v.top_p;
            if (typeof v.max_tokens === "number" && body.max_tokens === undefined) body.max_tokens = v.max_tokens;
        }
        const targetModelStr = body.model;
        const effectiveRequestedModel = injectModelName || (contextMarker ? `${modelStr}[${contextMarker}]` : modelStr);
        const comboModels = await getComboModels(targetModelStr);
        if (comboModels) {
            const comboStrategies = settings.comboStrategies || {};
            const comboSpecificStrategy = comboStrategies[modelStr]?.fallbackStrategy;
            const comboStrategy = comboSpecificStrategy || settings.comboStrategy || "fallback";
            const augmentedModels = await filterAdapterModels(keyAccess, augmentModelsWithCapacityAdapter(comboModels, requiredCapabilities, settings), comboModels);
            const adapterAdded = augmentedModels.filter((m) => !comboModels.includes(m));
            if (comboStrategy === "fusion") {
                log.info("CHAT", `Combo "${modelStr}" with ${comboModels.length} models (strategy: fusion)`);
                return await handleFusionChat({
                    body,
                    models: comboModels,
                    handleSingleModel: (b, m, isPanel) => {
                        let cleanRawReq = clientRawRequest;
                        if (isPanel && clientRawRequest) {
                            const { tools, tool_choice, ...cleanBody } = clientRawRequest.body || {};
                            cleanRawReq = { ...clientRawRequest, body: cleanBody };
                        }
                        return handleSingleModelChat(b, m, cleanRawReq, request, apiKey, effectiveRequestedModel, { comboName: targetModelStr, variantName: injectModelName });
                    },
                    log,
                    comboName: modelStr,
                    judgeModel: comboStrategies[modelStr]?.judgeModel,
                    tuning: comboStrategies[modelStr]?.fusionTuning,
                });
            }
            const comboStickyLimit = settings.comboStickyRoundRobinLimit;
            const comboCfg = comboStrategies[modelStr] || {};
            log.info("CHAT", `Combo "${modelStr}" with ${augmentedModels.length} models (strategy: ${comboStrategy}, sticky: ${comboStickyLimit})`);
            return await handleComboChat({
                body,
                models: augmentedModels,
                handleSingleModel: withCapacityAdapterStripping((b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey, effectiveRequestedModel, { comboName: targetModelStr, variantName: injectModelName }), adapterAdded),
                log,
                comboName: modelStr,
                comboStrategy,
                comboStickyLimit,
                sessionId,
                smartPolicy: comboCfg.smartPolicy || "smart",
                sessionSticky: comboCfg.sessionSticky !== false,
                confidenceThreshold: typeof comboCfg.confidenceThreshold === "number" ? comboCfg.confidenceThreshold : 0.8,
                resolveSmartChoice: comboStrategy === "smart"
                    ? (b, m) => resolveSmartChoice({
                        body: b,
                        models: m,
                        routerModel: comboCfg.routerModel,
                        log,
                    })
                    : null,
            });
        }
        const soloAugmented = await filterAdapterModels(keyAccess, augmentModelsWithCapacityAdapter([targetModelStr], requiredCapabilities, settings), [targetModelStr]);
        if (soloAugmented.length > 1) {
            const adapterAdded = soloAugmented.filter((m) => m !== targetModelStr);
            log.info("CHAT", `Capacity adapter for [${[...requiredCapabilities].join(",")}] on "${targetModelStr}" → trying ${soloAugmented.join(", ")}`);
            return await handleComboChat({
                body,
                models: soloAugmented,
                handleSingleModel: withCapacityAdapterStripping((b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey, effectiveRequestedModel, { variantName: injectModelName }), adapterAdded),
                log,
                comboName: targetModelStr,
                comboStrategy: getActiveAdapterStrategy(requiredCapabilities, settings)
            });
        }
        return await handleSingleModelChat(body, targetModelStr, clientRawRequest, request, apiKey, effectiveRequestedModel, { variantName: injectModelName });
    } finally {
        releaseKeySlot();
    }
}
async function handleSingleModelChat(body, modelStr, clientRawRequest = null, request = null, apiKey = null, requestedModel = null, injectMeta = {}) {
    const modelInfo = await getModelInfo(modelStr);
    if (!modelInfo.provider) {
        const comboModels = await getComboModels(modelStr);
        if (comboModels) {
            const chatSettings = await getSettings();
            const comboStrategies = chatSettings.comboStrategies || {};
            const comboSpecificStrategy = comboStrategies[modelStr]?.fallbackStrategy;
            const comboStrategy = comboSpecificStrategy || chatSettings.comboStrategy || "fallback";
            const requiredCapabilities = detectRequiredCapabilities(body);
            const keyAccess = await getKeyAccessContext(request);
            const augmentedModels = await filterAdapterModels(keyAccess, augmentModelsWithCapacityAdapter(comboModels, requiredCapabilities, chatSettings), comboModels);
            const adapterAdded = augmentedModels.filter((m) => !comboModels.includes(m));
            if (comboStrategy === "fusion") {
                log.info("CHAT", `Combo "${modelStr}" with ${comboModels.length} models (strategy: fusion)`);
                return handleFusionChat({
                    body,
                    models: comboModels,
                    handleSingleModel: (b, m, isPanel) => {
                        let cleanRawReq = clientRawRequest;
                        if (isPanel && clientRawRequest) {
                            const { tools, tool_choice, ...cleanBody } = clientRawRequest.body || {};
                            cleanRawReq = { ...clientRawRequest, body: cleanBody };
                        }
                        return handleSingleModelChat(b, m, cleanRawReq, request, apiKey, requestedModel, { ...injectMeta, comboName: injectMeta.comboName || modelStr });
                    },
                    log,
                    comboName: modelStr,
                    judgeModel: comboStrategies[modelStr]?.judgeModel,
                    tuning: comboStrategies[modelStr]?.fusionTuning,
                });
            }
            const comboStickyLimit = chatSettings.comboStickyRoundRobinLimit;
            const comboCfg = comboStrategies[modelStr] || {};
            const nestedSession = resolveSessionIdentity({ headers: clientRawRequest?.headers, body });
            const nestedSessionId = nestedSession?.sessionId || null;
            log.info("CHAT", `Combo "${modelStr}" with ${augmentedModels.length} models (strategy: ${comboStrategy}, sticky: ${comboStickyLimit})`);
            return handleComboChat({
                body,
                models: augmentedModels,
                handleSingleModel: withCapacityAdapterStripping((b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey, requestedModel, { ...injectMeta, comboName: injectMeta.comboName || modelStr }), adapterAdded),
                log,
                comboName: modelStr,
                comboStrategy,
                comboStickyLimit,
                sessionId: nestedSessionId,
                smartPolicy: comboCfg.smartPolicy || "smart",
                sessionSticky: comboCfg.sessionSticky !== false,
                confidenceThreshold: typeof comboCfg.confidenceThreshold === "number" ? comboCfg.confidenceThreshold : 0.8,
                resolveSmartChoice: comboStrategy === "smart"
                    ? (b, m) => resolveSmartChoice({
                        body: b,
                        models: m,
                        routerModel: comboCfg.routerModel,
                        log,
                    })
                    : null,
            });
        }
        log.warn("CHAT", "Invalid model format", { model: modelStr });
        return errorResponse(HTTP_STATUS.BAD_REQUEST, "Invalid model format");
    }
    const { provider, model } = modelInfo;
    const userAgent = request?.headers?.get("user-agent") || "";
    const excludeConnectionIds = new Set();
    let lastError = null;
    let lastStatus = null;
    let lastHeaders = null;
    const requestStartMs = Date.now();
    const MAX_RATE_LIMIT_WAIT_MS = 45000;
    const rateLimitWait = async (waitMs) => {
        if (!(waitMs > 0)) return false;
        if (Date.now() - requestStartMs + waitMs > MAX_RATE_LIMIT_WAIT_MS) return false;
        await new Promise((resolve) => setTimeout(resolve, waitMs + 250 + Math.floor(Math.random() * 750)));
        return true;
    };
    const preferredConnectionId = request?.headers?.get("x-9r-cli-token")
        ? (request?.headers?.get("x-9r-preferred-connection") || null)
        : null;
    while (true) {
        const credentials = await getProviderCredentials(provider, excludeConnectionIds, model, {
            requestedModel: requestedModel || model,
            ...(preferredConnectionId ? { preferredConnectionId } : {}),
        });
        if (!credentials || credentials.allRateLimited) {
            if (credentials?.allRateLimited) {
                const retryAtMs = credentials.retryAfter ? new Date(credentials.retryAfter).getTime() - Date.now() : 0;
                if (await rateLimitWait(Math.min(retryAtMs, 45000))) {
                    excludeConnectionIds.clear();
                    continue;
                }
                const errorMsg = lastError || credentials.lastError || "Unavailable";
                const status = HTTP_STATUS.SERVICE_UNAVAILABLE;
                log.warn("CHAT", `[${provider}/${model}] ${errorMsg} (${credentials.retryAfterHuman})`);
                return unavailableResponse(status, `[${provider}/${model}] ${errorMsg}`, credentials.retryAfter, credentials.retryAfterHuman, lastHeaders);
            }
            if (excludeConnectionIds.size === 0) {
                log.warn("AUTH", `No active credentials for provider: ${provider}`);
                return errorResponse(HTTP_STATUS.NOT_FOUND, `No active credentials for provider: ${provider}`);
            }
            log.warn("CHAT", "No more accounts available", { provider });
            return sanitizeErrorResponseIfNeeded(errorResponse(lastStatus || HTTP_STATUS.SERVICE_UNAVAILABLE, lastError || "All accounts unavailable", lastHeaders));
        }
        const refreshedCredentials = await checkAndRefreshToken(provider, credentials);
        if ((provider === "antigravity" || provider === "gemini-cli") && !refreshedCredentials.projectId) {
            const pid = await getProjectIdForConnection(credentials.connectionId, refreshedCredentials.accessToken, provider);
            if (pid) {
                refreshedCredentials.projectId = pid;
                updateProviderCredentials(credentials.connectionId, { projectId: pid }).catch(() => { });
            }
        }
        const chatSettings = await getSettings();
        const providerThinking = (chatSettings.providerThinking || {})[provider] || null;
        const secCfg = await getSecurityConfigCached().catch(() => null);
        const keyRecord = apiKey ? await getApiKeyByKey(apiKey).catch(() => null) : null;
        const reqPrefixSource = requestedModel && requestedModel.includes("/")
            ? requestedModel
            : modelStr && modelStr.includes("/")
                ? modelStr
                : null;
        const reqPrefix = reqPrefixSource
            ? reqPrefixSource.slice(0, reqPrefixSource.indexOf("/"))
            : null;
        const resolvedInjects = await resolvePromptInjections({
            apiKeyId: keyRecord?.id || null,
            prefix: reqPrefix,
            provider,
            requestedModel: requestedModel || modelStr || model,
            resolvedModel: `${provider}/${model}`,
            bareModel: model,
            comboName: injectMeta?.comboName || null,
            variantName: injectMeta?.variantName || null,
        });
        const promptInjects = secCfg?.promptAutoHarden
            ? [
                {
                    name: "anti-leak-shield",
                    mode: "single",
                    text: ANTI_LEAK_GUARDRAIL_TEXT,
                    position: "prepend",
                },
                ...resolvedInjects,
            ]
            : resolvedInjects;
        const result = await handleChatCore({
            body: { ...body, model: `${provider}/${model}` },
            modelInfo: { provider, model },
            credentials: refreshedCredentials,
            log,
            clientRawRequest,
            connectionId: credentials.connectionId,
            userAgent,
            apiKey,
            promptInjects,
            ccFilterNaming: !!chatSettings.ccFilterNaming,
            rtkEnabled: !!chatSettings.rtkEnabled,
            headroomEnabled: !!chatSettings.headroomEnabled,
            headroomUrl: chatSettings.headroomUrl || DEFAULT_HEADROOM_URL,
            headroomCompressUserMessages: !!chatSettings.headroomCompressUserMessages,
            headroomTimeoutMs: chatSettings.headroomTimeoutMs,
            cavemanEnabled: !!chatSettings.cavemanEnabled,
            cavemanLevel: chatSettings.cavemanLevel || "full",
            ponytailEnabled: !!chatSettings.ponytailEnabled,
            ponytailLevel: chatSettings.ponytailLevel || "full",
            customPromptEnabled: !!chatSettings.customPromptEnabled,
            customPrompt: chatSettings.customPrompt || "",
            pxpipeEnabled: !!chatSettings.pxpipeEnabled,
            pxpipeMinChars: chatSettings.pxpipeMinChars,
            pxpipeTimeoutMs: chatSettings.pxpipeTimeoutMs,
            pxpipeTransform: chatSettings.pxpipeEnabled ? await getPxpipeTransform() : null,
            onPxpipeEvent: appendPxpipeEvent,
            providerThinking,
            providerOverrides: (chatSettings.providerOverrides || {})[provider] || null,
            sourceFormatOverride: request?.url ? detectFormatByEndpoint(new URL(request.url).pathname, body) : null,
            onCredentialsRefreshed: async (newCreds) => {
                await updateProviderCredentials(credentials.connectionId, {
                    ...newCreds,
                    existingProviderSpecificData: credentials.providerSpecificData,
                    testStatus: "active"
                });
            },
            onRequestSuccess: async () => {
                await clearAccountError(credentials.connectionId, credentials, model);
                clearAntigravityStrikes(credentials.connectionId, model);
            }
        });
        if (result.success) {
            if (secCfg?.promptOutputLeakGuard) {
                const reqIp = extractRequestIp(request);
                return await wrapResponseWithLeakGuard(result.response, promptInjects, (reason) => {
                    recordPromptThreat({
                        request,
                        ip: reqIp,
                        category: "prompt_leak",
                        detail: `Output leak redacted (${reason})`,
                        action: "redacted",
                        apiKeyName: keyRecord?.name || null,
                    }).catch(() => {});
                });
            }
            return result.response;
        }
        let quotaResetMs = null;
        let resetsAtMs = result.resetsAtMs;
        if (provider === "antigravity" && (result.status === 409 || result.status === 429)) {
            quotaResetMs = await handleAntigravityQuotaError(credentials.connectionId, result.status, model, refreshedCredentials.accessToken, credentials.providerSpecificData);
            if (quotaResetMs)
                resetsAtMs = quotaResetMs;
        }
        const shouldFallback = provider === "antigravity" && quotaResetMs
            ? true
            : (await markAccountUnavailable(credentials.connectionId, result.status, result.error, provider, model, resetsAtMs)).shouldFallback;
        if (shouldFallback) {
            if (result.status === 429) {
                const waitMs = resetsAtMs ? Math.min(resetsAtMs - Date.now(), 45000) : 0;
                log.info("FALLBACK", `429 from ${credentials.connectionName}: resetsAt=${resetsAtMs ? Math.round((resetsAtMs - Date.now()) / 1000) + "s" : "none"} wait=${Math.round(waitMs / 1000)}s`);
                if (waitMs > 0 && await rateLimitWait(waitMs)) {
                    log.info("FALLBACK", `ACC:${credentials.connectionName} rate limited, waited for reset, retrying`);
                    excludeConnectionIds.clear();
                    continue;
                }
                return sanitizeErrorResponseIfNeeded(result.response);
            }
            log.warn("FALLBACK", `⇄ ACC:${credentials.connectionName} UNAVAILABLE (${result.status}) → NEXT ACCOUNT`);
            excludeConnectionIds.add(credentials.connectionId);
            lastError = result.error;
            lastStatus = result.status;
            lastHeaders = upstreamResponseHeaders(result.response?.headers);
            continue;
        }
        return sanitizeErrorResponseIfNeeded(result.response);
    }
}
