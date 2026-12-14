import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import { handleChat } from "@/sse/handlers/chat.js";
import { initTranslators } from "open-sse/translator/index.js";
import { executeAgentTool } from "@/lib/agentToolExecutor";
import { getChatSession, saveChatSession, createUuidV4, isValidUuidV4 } from "@/lib/chatSessionsStore";
import { listAgentSkills, getAgentSkill } from "@/lib/agentSkills";
import { listMemories } from "@/lib/agentMemory";

const RUNS_MAP = globalThis.__jaky_chat_runs || (globalThis.__jaky_chat_runs = new Map());
const SESSION_ACTIVE_RUN = globalThis.__jaky_session_active_run || (globalThis.__jaky_session_active_run = new Map());
let translatorsReady = false;

const APPROVAL_REQUIRED_TOOLS = new Set([
  "run_terminal",
  "run_tests",
  "install_package",
  "write_file",
  "patch_file",
  "delete_file",
  "install_skill",
  "delete_skill",
  "http_request",
  "web_fetch",
]);

const ALWAYS_PROMPT_UNLESS_EXPLICIT = new Set(["run_terminal", "install_package"]);

async function ensureTranslators() {
  if (!translatorsReady) {
    await initTranslators();
    translatorsReady = true;
  }
}

function safeParse(str, fallback) {
  try { return JSON.parse(str); } catch { return fallback; }
}

function textValue(value) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(" ");
  if (typeof value === "object") {
    if (typeof value.message === "string") return value.message;
    if (typeof value.error === "string") return value.error;
    if (typeof value.error?.message === "string") return value.error.message;
    try { return JSON.stringify(value); } catch { return String(value); }
  }
  return String(value);
}

function formatFileSize(bytes = 0) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function buildUserContent(message) {
  const text = textValue(message?.content).trim();
  const attachments = Array.isArray(message?.attachments) ? message.attachments : [];
  if (attachments.length === 0) return text;

  const docBlocks = [];
  const imageParts = [];
  for (const attachment of attachments) {
    if (attachment?.kind === "image" && attachment?.dataUrl) {
      imageParts.push({ type: "image_url", image_url: { url: attachment.dataUrl } });
    } else if (attachment?.kind === "audio" || attachment?.kind === "video") {
      docBlocks.push(`[Attached ${attachment.kind.toUpperCase()}: ${attachment.name} (${formatFileSize(attachment.size)})]`);
    } else if (attachment?.kind === "document") {
      const ext = attachment.ext || "text";
      const docBody = attachment.extractedText || attachment.note || "[Empty document]";
      docBlocks.push(`[Attached Document: ${attachment.name} (${ext.toUpperCase()}, ${formatFileSize(attachment.size)})]\n\`\`\`${ext}\n${docBody}\n\`\`\``);
    }
  }
  const combinedText = [text, ...docBlocks].filter(Boolean).join("\n\n");
  if (imageParts.length === 0) return combinedText || "Please analyze the attached file.";
  const content = [];
  if (combinedText) content.push({ type: "text", text: combinedText });
  content.push(...imageParts);
  return content;
}

function readAssistantText(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const choice = chunk.choices?.[0];
  const delta = choice?.delta || {};
  const pieces = [delta.content, choice?.message?.content, chunk.output_text, chunk.text]
    .map((v) => (typeof v === "string" ? v : ""))
    .filter(Boolean);
  return pieces[0] || "";
}

function readReasoningText(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const choice = chunk.choices?.[0];
  const delta = choice?.delta || {};
  const pieces = [delta.reasoning_content, delta.reasoning, delta.thinking, choice?.message?.reasoning_content]
    .map((v) => (typeof v === "string" ? v : ""))
    .filter(Boolean);
  return pieces[0] || "";
}

function splitInlineThinkTags(rawText) {
  const s = String(rawText || "");
  if (!s.includes("<think>")) return { thinking: "", visible: s };
  let thinking = "";
  let visible = s;
  const closedRe = /<think>([\s\S]*?)<\/think>/gi;
  visible = visible.replace(closedRe, (_, inner) => {
    thinking += (thinking ? "\n" : "") + inner;
    return "";
  });
  const openIdx = visible.indexOf("<think>");
  if (openIdx >= 0) {
    thinking += (thinking ? "\n" : "") + visible.slice(openIdx + 7);
    visible = visible.slice(0, openIdx);
  }
  return { thinking: thinking.trim(), visible: visible.trimStart() };
}

function mergeToolCallDeltas(acc, deltaCalls) {
  if (!Array.isArray(deltaCalls)) return;
  for (const tc of deltaCalls) {
    const idx = typeof tc.index === "number" ? tc.index : acc.length;
    if (!acc[idx]) {
      acc[idx] = {
        id: tc.id || `call_${crypto.randomUUID().slice(0, 8)}`,
        type: tc.type || "function",
        function: { name: tc.function?.name || "", arguments: tc.function?.arguments || "" },
      };
    } else {
      if (tc.id) acc[idx].id = tc.id;
      if (tc.function?.name) acc[idx].function.name += tc.function.name;
      if (tc.function?.arguments) acc[idx].function.arguments += tc.function.arguments;
    }
  }
}

function parseFallbackXmlToolCalls(text) {
  const calls = [];
  const regex = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const parsed = safeParse(match[1], null);
    if (parsed?.name) {
      calls.push({
        id: `call_${crypto.randomUUID().slice(0, 8)}`,
        type: "function",
        function: { name: String(parsed.name), arguments: JSON.stringify(parsed.arguments || {}) },
      });
    }
  }
  return calls;
}

function stripFallbackXmlToolCalls(text) {
  return String(text || "").replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "").trim();
}

function deriveFlatContentFromBlocks(blocks = []) {
  return blocks
    .filter((b) => b.type === "text" && textValue(b.content).trim())
    .map((b) => textValue(b.content).trim())
    .join("\n\n");
}

async function runInternalChatTurn({ modelId, messages, tools, sampling, signal, onTextChunk, onReasoningChunk }) {
  await ensureTranslators();
  const payload = { model: modelId, messages, stream: true };
  if (sampling?.temperature !== "" && sampling?.temperature !== undefined && !Number.isNaN(Number(sampling.temperature))) {
    payload.temperature = Number(sampling.temperature);
  }
  if (sampling?.topP !== "" && sampling?.topP !== undefined && !Number.isNaN(Number(sampling.topP))) {
    payload.top_p = Number(sampling.topP);
  }
  if (sampling?.maxTokens !== "" && sampling?.maxTokens !== undefined && Number(sampling.maxTokens) > 0) {
    payload.max_tokens = parseInt(sampling.maxTokens, 10);
  }
  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = "auto";
  }

  const fakeReq = new Request("http://127.0.0.1/api/dashboard/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(payload),
    signal,
  });

  const response = await handleChat(fakeReq, null, { skipApiKeyCheck: true });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    const parsedErr = safeParse(errText, null);
    const msg = parsedErr
      ? textValue(parsedErr.error?.message || parsedErr.error || parsedErr.message)
      : errText.slice(0, 300);
    throw new Error(msg || `Request failed (HTTP ${response.status})`);
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await response.json();
    if (data?.error) throw new Error(textValue(data.error));
    const msgObj = data?.choices?.[0]?.message || {};
    const reasoning = textValue(msgObj.reasoning_content || "");
    const text = textValue(msgObj.content || data?.output_text || "");
    if (reasoning && onReasoningChunk) onReasoningChunk(reasoning, reasoning);
    if (text && onTextChunk) onTextChunk(text, text);
    return { text, reasoning, toolCalls: Array.isArray(msgObj.tool_calls) ? msgObj.tool_calls : [] };
  }

  const reader = response.body?.getReader();
  if (!reader) return { text: "", reasoning: "", toolCalls: [] };

  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  let fullReasoning = "";
  const toolCallsAcc = [];

  while (true) {
    if (signal?.aborted) {
      try { await reader.cancel(); } catch {}
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("data:")) {
        const dataStr = trimmed.slice(5).trim();
        if (!dataStr || dataStr === "[DONE]") continue;
        const chunk = safeParse(dataStr, null);
        if (!chunk) continue;
        if (chunk.error) throw new Error(textValue(chunk.error));
        const deltaCalls = chunk.choices?.[0]?.delta?.tool_calls || chunk.choices?.[0]?.message?.tool_calls;
        if (deltaCalls) mergeToolCallDeltas(toolCallsAcc, deltaCalls);
        const rPiece = readReasoningText(chunk);
        if (rPiece) {
          fullReasoning += rPiece;
          if (onReasoningChunk) onReasoningChunk(rPiece, fullReasoning);
        }
        const piece = readAssistantText(chunk);
        if (piece) {
          fullText += piece;
          if (onTextChunk) onTextChunk(piece, fullText);
        }
      } else if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        const obj = safeParse(trimmed, null);
        if (obj?.error) throw new Error(textValue(obj.error));
        const rPiece = readReasoningText(obj);
        if (rPiece) {
          fullReasoning += rPiece;
          if (onReasoningChunk) onReasoningChunk(rPiece, fullReasoning);
        }
        const piece = readAssistantText(obj);
        if (piece) {
          fullText += piece;
          if (onTextChunk) onTextChunk(piece, fullText);
        }
      }
    }
  }

  return { text: fullText, reasoning: fullReasoning, toolCalls: toolCallsAcc.filter((tc) => tc?.function?.name) };
}

export function getChatRun(runId) {
  return RUNS_MAP.get(runId) || null;
}

export function getActiveRunForSession(sessionId) {
  const runId = SESSION_ACTIVE_RUN.get(String(sessionId || "").toLowerCase());
  if (!runId) return null;
  const run = RUNS_MAP.get(runId);
  if (!run || run.status !== "running") return null;
  return run;
}

export function serializeRunSnapshot(run) {
  if (!run) return null;
  return {
    runId: run.runId,
    sessionId: run.sessionId,
    assistantMessageId: run.assistantMessageId,
    status: run.status,
    mode: run.mode,
    content: run.content,
    blocks: run.blocks,
    plan: run.plan,
    steps: run.steps,
    artifacts: run.artifacts,
    compareResults: run.compareResults,
    pendingApproval: run.pendingApproval,
    error: run.error,
    workspaceDirty: run.workspaceDirty,
    skillsDirty: run.skillsDirty,
    memoryDirty: run.memoryDirty,
  };
}

export function approveRunTool(runId, decision) {
  const run = RUNS_MAP.get(runId);
  if (!run || !run.approvalResolver) return { ok: false, error: "No pending approval" };
  const clean = ["approve", "always", "reject"].includes(decision) ? decision : "reject";
  if (clean === "always" && run.pendingApproval?.toolName) {
    run.alwaysAllowed[run.pendingApproval.toolName] = true;
  }
  const resolver = run.approvalResolver;
  run.approvalResolver = null;
  run.pendingApproval = null;
  run.emitter.emit("update", serializeRunSnapshot(run));
  resolver(clean);
  return { ok: true, decision: clean };
}

export function stopChatRun(runId) {
  const run = RUNS_MAP.get(runId);
  if (!run) return { ok: false, error: "Run not found" };
  if (run.approvalResolver) {
    const r = run.approvalResolver;
    run.approvalResolver = null;
    run.pendingApproval = null;
    r("reject");
  }
  try { run.controller.abort(); } catch {}
  return { ok: true };
}

export function stopSessionActiveRun(sessionId) {
  const active = getActiveRunForSession(sessionId);
  if (active) stopChatRun(active.runId);
}

export function startChatRun({
  sessionId,
  sessionMeta,
  baseMessages,
  mode,
  model,
  compareModel,
  tools = [],
  sampling = {},
  autoApproveAll = false,
  alwaysAllowedTools = {},
  ip = "",
}) {
  const safeSessionId = isValidUuidV4(sessionId) ? sessionId.toLowerCase() : createUuidV4();
  stopSessionActiveRun(safeSessionId);

  const runId = createUuidV4();
  const assistantMessageId = createUuidV4();
  const effectiveMode = ["chat", "agent", "compare"].includes(mode) ? mode : "chat";
  const isCompare = effectiveMode === "compare" && compareModel?.requestModel;

  const initialCompare = isCompare
    ? [
        { key: "a", modelName: model.name, requestModel: model.requestModel, content: "", ttftMs: null, totalMs: null, status: "streaming" },
        { key: "b", modelName: compareModel.name, requestModel: compareModel.requestModel, content: "", ttftMs: null, totalMs: null, status: "streaming" },
      ]
    : null;

  const assistantMsg = {
    id: assistantMessageId,
    role: "assistant",
    mode: effectiveMode,
    modelName: isCompare ? `${model.name} vs ${compareModel.name}` : model.name,
    content: "",
    blocks: [],
    plan: [],
    steps: [],
    artifacts: [],
    compareResults: initialCompare,
    createdAt: new Date().toISOString(),
    status: "streaming",
  };

  const existing = getChatSession(safeSessionId);
  const fullSession = saveChatSession({
    ...(existing || {}),
    ...(sessionMeta || {}),
    id: safeSessionId,
    mode: effectiveMode,
    providerId: model.providerId || existing?.providerId || "",
    providerName: model.providerName || existing?.providerName || "",
    modelId: model.id || existing?.modelId || "",
    modelName: model.name || existing?.modelName || "",
    compareModelId: compareModel?.id || existing?.compareModelId || "",
    messages: [...baseMessages, assistantMsg],
    updatedAt: new Date().toISOString(),
  });

  const run = {
    runId,
    sessionId: safeSessionId,
    assistantMessageId,
    status: "running",
    mode: effectiveMode,
    content: "",
    blocks: [],
    plan: [],
    steps: [],
    artifacts: [],
    compareResults: initialCompare,
    pendingApproval: null,
    approvalResolver: null,
    alwaysAllowed: { ...(alwaysAllowedTools || {}) },
    autoApproveAll: Boolean(autoApproveAll),
    error: null,
    workspaceDirty: false,
    skillsDirty: false,
    memoryDirty: false,
    controller: new AbortController(),
    emitter: new EventEmitter(),
    lastDiskSync: 0,
  };
  run.emitter.setMaxListeners(30);
  RUNS_MAP.set(runId, run);
  SESSION_ACTIVE_RUN.set(safeSessionId, runId);

  const persistSessionProgress = (force = false) => {
    const now = Date.now();
    if (!force && now - run.lastDiskSync < 750) return;
    run.lastDiskSync = now;
    try {
      const latest = getChatSession(safeSessionId) || fullSession;
      const updatedMsgs = (latest.messages || []).map((m) =>
        m.id === assistantMessageId
          ? {
              ...m,
              content: run.content,
              blocks: run.blocks,
              plan: run.plan,
              steps: run.steps,
              artifacts: run.artifacts,
              compareResults: run.compareResults,
              status: run.status === "running" ? "streaming" : run.status,
            }
          : m
      );
      saveChatSession({ ...latest, messages: updatedMsgs, updatedAt: new Date().toISOString() });
    } catch {}
  };

  const emitUpdate = (forceDisk = false) => {
    persistSessionProgress(forceDisk);
    run.emitter.emit("update", serializeRunSnapshot(run));
  };

  const emitDelta = (deltaPayload) => {
    persistSessionProgress(false);
    run.emitter.emit("delta", {
      runId: run.runId,
      assistantMessageId: run.assistantMessageId,
      ...deltaPayload,
    });
  };

  const requestApproval = (toolName, args) => {
    if (!APPROVAL_REQUIRED_TOOLS.has(toolName)) return Promise.resolve("approve");
    if (run.alwaysAllowed[toolName]) return Promise.resolve("approve");
    if (run.autoApproveAll && !ALWAYS_PROMPT_UNLESS_EXPLICIT.has(toolName)) return Promise.resolve("approve");
    return new Promise((resolve) => {
      run.approvalResolver = resolve;
      run.pendingApproval = { id: createUuidV4(), toolName, args };
      emitUpdate(true);
    });
  };

  (async () => {
    try {
      if (isCompare) {
        const pair = [model, compareModel];
        const convMsgs = [
          ...(sampling?.systemPrompt?.trim() ? [{ role: "system", content: sampling.systemPrompt.trim() }] : []),
          ...baseMessages.map((m) => ({
            role: m.role,
            content: m.role === "user" ? buildUserContent(m) : textValue(m.content),
          })),
        ];

        await Promise.all(
          pair.map(async (slotModel, idx) => {
            const started = Date.now();
            try {
              const res = await runInternalChatTurn({
                modelId: slotModel.requestModel || slotModel.id,
                messages: convMsgs,
                tools: [],
                sampling,
                signal: run.controller.signal,
                onTextChunk: (piece, partial) => {
                  if (run.compareResults[idx].ttftMs === null) {
                    run.compareResults[idx].ttftMs = Date.now() - started;
                  }
                  run.compareResults[idx].content = partial;
                  run.content = run.compareResults.map((r) => `### ${r.modelName}\n${r.content}`).join("\n\n---\n\n");
                  emitDelta({ kind: "compare_chunk", index: idx, chunk: piece, ttftMs: run.compareResults[idx].ttftMs });
                },
              });
              run.compareResults[idx].content = res.text || run.compareResults[idx].content || "(No response)";
              run.compareResults[idx].totalMs = Date.now() - started;
              run.compareResults[idx].status = "done";
              run.content = run.compareResults.map((r) => `### ${r.modelName}\n${r.content}`).join("\n\n---\n\n");
              emitUpdate(true);
            } catch (err) {
              run.compareResults[idx].content = `Error: ${textValue(err?.message || err)}`;
              run.compareResults[idx].totalMs = Date.now() - started;
              run.compareResults[idx].status = "error";
              emitUpdate(true);
            }
          })
        );
        run.status = "done";
        emitUpdate(true);
        return;
      }

      const isAgent = effectiveMode === "agent";
      const lastUserMsg = [...baseMessages].reverse().find((m) => m.role === "user");
      const lastUserText = textValue(lastUserMsg?.content || "").trim();
      const explicitSkillMatch = /^\/([a-z0-9-_]+)(?:\s+([\s\S]*))?$/i.exec(lastUserText);
      let explicitSkillContext = "";
      if (explicitSkillMatch) {
        try {
          const sk = getAgentSkill(explicitSkillMatch[1].toLowerCase());
          if (sk?.content) {
            explicitSkillContext = `\n\n<invoked_skill slug="${sk.slug}" name="${sk.name}">\nThe user explicitly invoked /${sk.slug}. Follow these skill instructions strictly:\n${sk.content}\n</invoked_skill>`;
          }
        } catch {}
      }

      const skillsList = isAgent ? listAgentSkills() : [];
      const memList = isAgent ? listMemories() : [];
      const skillsCatalog = skillsList.length > 0
        ? `\n\n<available_skills>\nProgressive Disclosure: Scan this catalog before starting a task. Whenever the user's request matches a skill's description, AUTOMATICALLY call read_skill(slug) first to load its full instructions on-demand and follow them — the user does NOT need to type /slug manually. You can also create/install new skills via install_skill.\n${skillsList.map((s) => `- ${s.slug} (${s.name}): ${s.description || "Custom agent skill"}`).join("\n")}\n</available_skills>`
        : "";
      const memSummary = memList.length > 0
        ? `\n\n<persistent_memory>\n${memList.slice(0, 8).map((m) => `- [${m.key}]: ${m.content}`).join("\n")}\n</persistent_memory>`
        : "";
      const customSys = sampling?.systemPrompt?.trim() ? `\n\nUser Custom System Instructions:\n${sampling.systemPrompt.trim()}` : "";

      const convMsgs = baseMessages.map((m) => ({
        role: m.role,
        content: m.role === "user" ? buildUserContent(m) : textValue(m.content),
      }));

      const workingMessages = isAgent
        ? [
            {
              role: "system",
              content: `You are a Claude/AGY-class autonomous AI Agent inside JakyRouter Playground with VPS terminal access (run_terminal with optional cwd, always requires user approval), VPS health telemetry (vps_info), automated test runner (run_tests), package installer (install_package), live execution checklist (update_plan), persistent memory (save_memory, search_memory, delete_memory), workspace file tools (list_files, find_files, grep_search, read_file, write_file, patch_file, delete_file, send_file), interactive live web preview (preview_web), rich media tools (generate_svg, generate_image, generate_audio, generate_video), HTTP REST client (http_request), web_search & web_fetch, skills manager (list_skills, read_skill, install_skill, delete_skill), router_status, calculator, and clock.${skillsCatalog}${memSummary}${explicitSkillContext}${customSys}\n\nWork seamlessly end-to-end: check if any available skill matches the ask and load it via read_skill automatically; for multi-step work call tools cleanly, verify results, and deliver final answers with crisp Markdown (LaTeX math via $...$ and $$...$$, Mermaid diagrams, tables, callouts, and fenced code blocks). Keep intermediate narration brief and natural before calling tools.`,
            },
            ...convMsgs,
          ]
        : [
            ...(sampling?.systemPrompt?.trim() ? [{ role: "system", content: sampling.systemPrompt.trim() }] : []),
            ...convMsgs,
          ];

      const maxTurns = isAgent && Array.isArray(tools) && tools.length > 0 ? 20 : 1;

      for (let stepIdx = 0; stepIdx < maxTurns; stepIdx++) {
        const turnThinkId = createUuidV4();
        const turnTextId = createUuidV4();
        let thinkBlock = null;
        let textBlock = null;
        let thinkStartedAt = 0;

        const ensureThinkBlock = () => {
          if (!thinkBlock) {
            thinkStartedAt = Date.now();
            thinkBlock = { id: turnThinkId, type: "thinking", content: "", done: false, durationMs: 0 };
            run.blocks = [...run.blocks, thinkBlock];
          }
          return thinkBlock;
        };

        const ensureTextBlock = () => {
          if (!textBlock) {
            if (thinkBlock && !thinkBlock.done) {
              thinkBlock.done = true;
              thinkBlock.durationMs = Date.now() - thinkStartedAt;
            }
            textBlock = { id: turnTextId, type: "text", content: "" };
            run.blocks = [...run.blocks, textBlock];
          }
          return textBlock;
        };

        const turnResult = await runInternalChatTurn({
          modelId: model.requestModel || model.id,
          messages: workingMessages,
          tools: isAgent ? tools : [],
          sampling,
          signal: run.controller.signal,
          onReasoningChunk: (rPiece, fullR) => {
            const tb = ensureThinkBlock();
            tb.content = fullR;
            tb.durationMs = Date.now() - thinkStartedAt;
            emitDelta({ kind: "thinking", blockId: tb.id, content: tb.content, durationMs: tb.durationMs });
          },
          onTextChunk: (_piece, fullRaw) => {
            const { thinking, visible } = splitInlineThinkTags(fullRaw);
            if (thinking) {
              const tb = ensureThinkBlock();
              tb.content = thinking;
              tb.durationMs = Date.now() - thinkStartedAt;
              emitDelta({ kind: "thinking", blockId: tb.id, content: tb.content, durationMs: tb.durationMs });
            }
            const cleanVisible = isAgent ? stripFallbackXmlToolCalls(visible) : visible;
            if (cleanVisible) {
              const blk = ensureTextBlock();
              blk.content = cleanVisible;
              run.content = deriveFlatContentFromBlocks(run.blocks);
              emitDelta({ kind: "text", blockId: blk.id, content: blk.content, fullContent: run.content });
            }
          },
        });

        if (thinkBlock && !thinkBlock.done) {
          thinkBlock.done = true;
          thinkBlock.durationMs = Date.now() - thinkStartedAt;
        }

        const { thinking: finalInlineThink, visible: finalVisibleRaw } = splitInlineThinkTags(turnResult.text);
        if (finalInlineThink) {
          const tb = ensureThinkBlock();
          tb.content = finalInlineThink;
          tb.done = true;
          tb.durationMs = tb.durationMs || (Date.now() - thinkStartedAt);
        }

        let toolCalls = turnResult.toolCalls || [];
        if (isAgent && toolCalls.length === 0 && finalVisibleRaw.includes("<tool_call>")) {
          toolCalls = parseFallbackXmlToolCalls(finalVisibleRaw);
        }

        const cleanTurnText = isAgent ? stripFallbackXmlToolCalls(finalVisibleRaw) : finalVisibleRaw;
        if (cleanTurnText) {
          const blk = ensureTextBlock();
          blk.content = cleanTurnText;
        }
        run.content = deriveFlatContentFromBlocks(run.blocks);

        if (!isAgent || toolCalls.length === 0 || stepIdx === maxTurns - 1) {
          emitUpdate(true);
          break;
        }

        workingMessages.push({
          role: "assistant",
          content: cleanTurnText || null,
          tool_calls: toolCalls,
        });

        let activeToolBlock = run.blocks[run.blocks.length - 1];
        if (!activeToolBlock || activeToolBlock.type !== "tools") {
          activeToolBlock = { id: createUuidV4(), type: "tools", steps: [] };
          run.blocks = [...run.blocks, activeToolBlock];
        }

        for (const tc of toolCalls) {
          const toolName = tc.function?.name || "";
          const parsedArgs = safeParse(tc.function?.arguments || "{}", {});
          const decision = await requestApproval(toolName, parsedArgs);

          if (decision === "reject") {
            const rejectedStep = {
              id: tc.id || createUuidV4(),
              name: toolName,
              arguments: parsedArgs,
              status: "rejected",
              output: { rejected: true, reason: "User rejected tool execution" },
              durationMs: 0,
            };
            activeToolBlock.steps = [...activeToolBlock.steps, rejectedStep];
            run.steps = [...run.steps, rejectedStep];
            run.blocks = [...run.blocks];
            emitUpdate(true);
            workingMessages.push({
              role: "tool",
              tool_call_id: tc.id || rejectedStep.id,
              name: toolName,
              content: JSON.stringify(rejectedStep.output),
            });
            continue;
          }

          const stepRecord = {
            id: tc.id || createUuidV4(),
            name: toolName,
            arguments: parsedArgs,
            status: "running",
            output: undefined,
            durationMs: undefined,
          };
          activeToolBlock.steps = [...activeToolBlock.steps, stepRecord];
          run.steps = [...run.steps, stepRecord];
          run.blocks = [...run.blocks];
          emitUpdate(true);

          const started = Date.now();
          let toolOutput;
          let ok = true;
          try {
            const out = await executeAgentTool({
              name: toolName,
              arguments: parsedArgs,
              sessionId: safeSessionId,
              ip,
            });
            ok = out.ok !== false;
            toolOutput = out.result;
            if (out.artifact) {
              const existsIdx = run.artifacts.findIndex((a) => a.path === out.artifact.path);
              if (existsIdx >= 0) run.artifacts[existsIdx] = out.artifact;
              else run.artifacts = [...run.artifacts, out.artifact];
            }
            if (Array.isArray(out.plan)) run.plan = out.plan;
            if (["write_file", "patch_file", "delete_file", "generate_svg", "generate_image", "generate_audio", "generate_video", "preview_web", "run_terminal", "install_package"].includes(toolName)) {
              run.workspaceDirty = true;
            }
            if (["install_skill", "delete_skill"].includes(toolName)) run.skillsDirty = true;
            if (["save_memory", "delete_memory"].includes(toolName)) run.memoryDirty = true;
          } catch (toolErr) {
            ok = false;
            toolOutput = { error: textValue(toolErr?.message || toolErr) };
          }

          stepRecord.status = ok ? "done" : "error";
          stepRecord.output = toolOutput;
          stepRecord.durationMs = Date.now() - started;
          activeToolBlock.steps = [...activeToolBlock.steps];
          run.steps = [...run.steps];
          run.blocks = [...run.blocks];
          emitUpdate(true);

          workingMessages.push({
            role: "tool",
            tool_call_id: tc.id || stepRecord.id,
            name: toolName,
            content: typeof toolOutput === "string" ? toolOutput : JSON.stringify(toolOutput),
          });
        }
      }

      run.content = deriveFlatContentFromBlocks(run.blocks) || run.content;
      if (!run.content && run.artifacts.length > 0) {
        const msg = "Delivered file(s) below.";
        run.content = msg;
        run.blocks = [...run.blocks, { id: createUuidV4(), type: "text", content: msg }];
      } else if (!run.content) {
        const msg = "(No response content)";
        run.content = msg;
        run.blocks = [...run.blocks, { id: createUuidV4(), type: "text", content: msg }];
      }
      run.status = "done";
      emitUpdate(true);
    } catch (error) {
      if (error?.name === "AbortError" || run.controller.signal.aborted) {
        run.content = deriveFlatContentFromBlocks(run.blocks) || run.content || "(Stopped)";
        if (run.blocks.length === 0) {
          run.blocks = [{ id: createUuidV4(), type: "text", content: run.content }];
        }
        run.status = "done";
      } else {
        const errText = textValue(error?.message || error);
        run.error = errText;
        run.content = deriveFlatContentFromBlocks(run.blocks) || run.content || `Error: ${errText}`;
        if (run.blocks.length === 0) {
          run.blocks = [{ id: createUuidV4(), type: "text", content: run.content }];
        }
        run.status = "error";
      }
      emitUpdate(true);
    } finally {
      if (SESSION_ACTIVE_RUN.get(safeSessionId) === runId) {
        SESSION_ACTIVE_RUN.delete(safeSessionId);
      }
      run.emitter.emit("end", serializeRunSnapshot(run));
      setTimeout(() => {
        if (RUNS_MAP.get(runId)?.status !== "running") {
          RUNS_MAP.delete(runId);
        }
      }, 30 * 60 * 1000);
    }
  })();

  return { runId, sessionId: safeSessionId, assistantMessageId, session: fullSession };
}
