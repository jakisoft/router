import { getApiKeyByKey, getApiKeyUsage, recordApiKeyUsage } from "@/lib/localDb";
import { peekKeyLimits, admitKeyRequest, getKeyLimitUsage } from "@/lib/keyRateLimiter";
import { extractRequestIp, ipMatchesRule } from "@/lib/ipSecurity";
import { extractClientApiKey } from "@/sse/services/keyAccess.js";

function quotaErrorResponse(status, message, type, extraHeaders = {}) {
  return Response.json(
    { error: { message, type } },
    {
      status,
      headers: {
        "Content-Type": "application/json",
        ...extraHeaders,
      },
    }
  );
}

export async function enforceApiKeyLimits(request, { countRequest = true } = {}) {
  const rawKey = extractClientApiKey(request);
  if (!rawKey) return { denied: null, keyRecord: null, release: () => {} };

  const keyRecord = await getApiKeyByKey(rawKey).catch(() => null);
  if (!keyRecord) return { denied: null, keyRecord: null, release: () => {} };

  if (keyRecord.isActive === false) {
    return {
      denied: quotaErrorResponse(403, "This API key is paused", "api_key_paused"),
      keyRecord,
      release: () => {},
    };
  }

  const limits = keyRecord.limits || {};

  if (limits.expiresAt) {
    const expMs = new Date(limits.expiresAt).getTime();
    if (!Number.isNaN(expMs) && expMs <= Date.now()) {
      return {
        denied: quotaErrorResponse(403, "This API key has expired", "api_key_expired"),
        keyRecord,
        release: () => {},
      };
    }
  }

  if (Array.isArray(limits.allowedIps) && limits.allowedIps.length > 0) {
    const clientIp = extractRequestIp(request);
    const matched = limits.allowedIps.some((rule) => ipMatchesRule(clientIp, rule));
    if (!matched) {
      return {
        denied: quotaErrorResponse(
          403,
          `This API key is not allowed from IP address ${clientIp}`,
          "ip_not_whitelisted"
        ),
        keyRecord,
        release: () => {},
      };
    }
  }

  if (!countRequest) {
    return { denied: null, keyRecord, release: () => {} };
  }

  const rateVerdict = peekKeyLimits(keyRecord.id, limits);
  if (rateVerdict.blocked) {
    const labelMap = {
      rpm: "requests per minute",
      rph: "requests per hour",
      rpd: "requests per day",
      concurrency: "concurrent requests",
    };
    return {
      denied: quotaErrorResponse(
        429,
        `API key rate limit exceeded (${rateVerdict.used}/${rateVerdict.limit} ${labelMap[rateVerdict.kind] || rateVerdict.kind})`,
        "rate_limit_exceeded",
        { "Retry-After": String(rateVerdict.retryAfterSec || 5) }
      ),
      keyRecord,
      release: () => {},
    };
  }

  const needsQuotaCheck =
    limits.maxRequestsDay ||
    limits.maxRequestsMonth ||
    limits.maxRequestsTotal ||
    limits.maxTokensDay ||
    limits.maxTokensMonth ||
    limits.maxTokensTotal ||
    limits.maxCostDay ||
    limits.maxCostMonth ||
    limits.maxCostTotal;

  if (needsQuotaCheck) {
    const usage = await getApiKeyUsage(keyRecord.id);
    if (limits.maxRequestsDay && usage.dayRequests >= limits.maxRequestsDay) {
      return {
        denied: quotaErrorResponse(429, `Daily request limit reached (${usage.dayRequests}/${limits.maxRequestsDay})`, "quota_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
    if (limits.maxRequestsMonth && usage.monthRequests >= limits.maxRequestsMonth) {
      return {
        denied: quotaErrorResponse(429, `Monthly request limit reached (${usage.monthRequests}/${limits.maxRequestsMonth})`, "quota_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
    if (limits.maxRequestsTotal && usage.totalRequests >= limits.maxRequestsTotal) {
      return {
        denied: quotaErrorResponse(429, `Total request limit reached (${usage.totalRequests}/${limits.maxRequestsTotal})`, "quota_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
    if (limits.maxTokensDay && usage.dayTokens >= limits.maxTokensDay) {
      return {
        denied: quotaErrorResponse(429, `Daily token limit reached (${usage.dayTokens}/${limits.maxTokensDay})`, "quota_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
    if (limits.maxTokensMonth && usage.monthTokens >= limits.maxTokensMonth) {
      return {
        denied: quotaErrorResponse(429, `Monthly token limit reached (${usage.monthTokens}/${limits.maxTokensMonth})`, "quota_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
    if (limits.maxTokensTotal && usage.totalTokens >= limits.maxTokensTotal) {
      return {
        denied: quotaErrorResponse(429, `Total token limit reached (${usage.totalTokens}/${limits.maxTokensTotal})`, "quota_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
    if (limits.maxCostDay && usage.dayCost >= limits.maxCostDay) {
      return {
        denied: quotaErrorResponse(402, `Daily budget limit reached ($${usage.dayCost.toFixed(4)}/$${limits.maxCostDay})`, "budget_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
    if (limits.maxCostMonth && usage.monthCost >= limits.maxCostMonth) {
      return {
        denied: quotaErrorResponse(402, `Monthly budget limit reached ($${usage.monthCost.toFixed(4)}/$${limits.maxCostMonth})`, "budget_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
    if (limits.maxCostTotal && usage.totalCost >= limits.maxCostTotal) {
      return {
        denied: quotaErrorResponse(402, `Total budget limit reached ($${usage.totalCost.toFixed(4)}/$${limits.maxCostTotal})`, "budget_exceeded"),
        keyRecord,
        release: () => {},
      };
    }
  }

  const release = admitKeyRequest(keyRecord.id);
  recordApiKeyUsage(keyRecord.id, { requests: 1, tokens: 0, cost: 0 }).catch(() => {});

  return { denied: null, keyRecord, release };
}

export function getKeyRuntimeRateUsage(keyId) {
  return getKeyLimitUsage(keyId);
}
