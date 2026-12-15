import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import { handleChat } from "@/sse/handlers/chat.js";
import { initTranslators } from "open-sse/translator/index.js";
import { executeAgentTool } from "@/lib/agentToolExecutor";
import { getSessionDir, listWorkspaceFiles, readWorkspaceFile } from "@/lib/agentWorkspace";
import { getChatSession, saveChatSession, createUuidV4, isValidUuidV4 } from "@/lib/chatSessionsStore";
import { listAgentSkills, getAgentSkill, patchAgentSkill, findRelevantLearnedSkills } from "@/lib/agentSkills";
import { listMemories, saveMemory } from "@/lib/agentMemory";

const RUNS_MAP = globalThis.__jaky_chat_runs || (globalThis.__jaky_chat_runs = new Map());
const SESSION_ACTIVE_RUN = globalThis.__jaky_session_active_run || (globalThis.__jaky_session_active_run = new Map());
let translatorsReady = false;

const STREAM_STALL_TIMEOUT_MS = 120000;
const MAX_TRANSIENT_RETRIES = 3;
const COMPACTION_CHAR_THRESHOLD = 175000;

const APPROVAL_REQUIRED_TOOLS = new Set([
  "run_terminal",
  "run_code",
  "run_tests",
  "install_package",
  "install_skill",
  "http_request",
]);

const ALWAYS_PROMPT_UNLESS_EXPLICIT = new Set(["run_terminal", "install_package"]);

const PLAN_MODE_MUTATING_TOOLS = new Set([
  "write_file",
  "patch_file",
  "create_folder",
  "move_file",
  "delete_file",
  "archive_files",
  "unarchive_file",
  "run_terminal",
  "run_code",
  "run_tests",
  "install_package",
  "install_skill",
  "patch_skill",
]);

const PARALLEL_READ_ONLY_TOOLS = new Set([
  "read_file",
  "list_files",
  "grep_search",
  "web_search",
  "web_fetch",
  "git_tool",
  "vps_info",
  "check_services",
  "search_memory",
  "list_skills",
  "read_skill",
  "router_status",
  "calculator",
  "current_time",
]);

const MAX_COMPLETION_GATE_NUDGES = 2;

async function ensureTranslators() {
  if (!translatorsReady) {
    await initTranslators();
    translatorsReady = true;
  }
}

function safeParse(str, fallback) {
  try { return JSON.parse(str); } catch { return fallback; }
}

function parseToolArgsStrict(rawStr) {
  const s = String(rawStr ?? "").trim();
  if (!s) return { ok: true, value: {} };
  try {
    const parsed = JSON.parse(s);
    if (parsed && typeof parsed === "object") return { ok: true, value: parsed };
    return { ok: false, error: "Tool arguments must be a JSON object" };
  } catch (err) {
    return { ok: false, error: err?.message || "Invalid JSON arguments" };
  }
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

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
    };
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

function isRetryableError(error) {
  if (!error) return false;
  if (error.isStallTimeout) return true;
  if (typeof error.httpStatus === "number" && (error.httpStatus === 429 || error.httpStatus === 408 || (error.httpStatus >= 500 && error.httpStatus <= 599))) {
    return true;
  }
  const msg = String(error.message || "").toLowerCase();
  return (
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("econnrefused") ||
    msg.includes("socket hang up") ||
    msg.includes("fetch failed") ||
    msg.includes("network") ||
    msg.includes("rate limit") ||
    msg.includes("overloaded") ||
    msg.includes("temporarily unavailable") ||
    msg.includes("bad gateway") ||
    msg.includes("service unavailable") ||
    msg.includes("gateway timeout") ||
    msg.includes("terminated") ||
    msg.includes("empty stream")
  );
}

function resolveAttachmentImageDataUrl(attachment, sessionId) {
  if (attachment?.dataUrl && String(attachment.dataUrl).startsWith("data:")) {
    return attachment.dataUrl;
  }
  if (attachment?.workspacePath && sessionId) {
    try {
      const entry = readWorkspaceFile(sessionId, attachment.workspacePath);
      if (entry?.buffer && entry.buffer.length <= 15 * 1024 * 1024) {
        const mime = entry.mimeType?.split(";")[0] || "image/png";
        return `data:${mime};base64,${entry.buffer.toString("base64")}`;
      }
    } catch {}
  }
  return "";
}

function buildUserContent(message, sessionId) {
  const text = textValue(message?.content).trim();
  const attachments = Array.isArray(message?.attachments) ? message.attachments : [];
  if (attachments.length === 0) return text;

  const docBlocks = [];
  const imageParts = [];
  for (const attachment of attachments) {
    const wsNote = attachment?.workspacePath ? ` [workspace path: ${attachment.workspacePath}]` : "";
    if (attachment?.kind === "image") {
      const imgUrl = resolveAttachmentImageDataUrl(attachment, sessionId);
      if (imgUrl) {
        imageParts.push({ type: "image_url", image_url: { url: imgUrl } });
      }
      if (wsNote) {
        docBlocks.push(`[Attached Image: ${attachment.name} (${formatFileSize(attachment.size)})${wsNote}]`);
      }
    } else if (attachment?.kind === "audio" || attachment?.kind === "video") {
      docBlocks.push(`[Attached ${attachment.kind.toUpperCase()}: ${attachment.name} (${formatFileSize(attachment.size)})${wsNote}]`);
    } else if (attachment?.kind === "document") {
      const ext = attachment.ext || "text";
      let docBody = attachment.extractedText || "";
      if (!docBody && attachment.workspacePath && sessionId) {
        try {
          const entry = readWorkspaceFile(sessionId, attachment.workspacePath);
          if (entry?.text) docBody = entry.text.slice(0, 60000);
        } catch {}
      }
      docBody = docBody || attachment.note || "[Binary document stored in workspace]";
      docBlocks.push(`[Attached Document: ${attachment.name} (${ext.toUpperCase()}, ${formatFileSize(attachment.size)})${wsNote}]\n\`\`\`${ext}\n${docBody}\n\`\`\``);
    }
  }
  const combinedText = [text, ...docBlocks].filter(Boolean).join("\n\n");
  if (imageParts.length === 0) return combinedText || "Please analyze the attached file.";
  const content = [];
  if (combinedText) content.push({ type: "text", text: combinedText });
  content.push(...imageParts);
  return content;
}

function stripInternalContextTags(text = "") {
  return String(text || "")
    .replace(/<previous_turn_context>[\s\S]*?<\/previous_turn_context>/gi, "")
    .replace(/<previous_turn_context>[\s\S]*$/gi, "")
    .trim();
}

function buildPreviousAssistantContent(message) {
  return stripInternalContextTags(textValue(message?.content));
}

function buildRecentToolHistorySummary(baseMessages = []) {
  const lines = [];
  for (const m of baseMessages.slice(-6)) {
    if (m.role !== "assistant") continue;
    const steps = Array.isArray(m.steps) ? m.steps : [];
    const artifacts = Array.isArray(m.artifacts) ? m.artifacts : [];
    if (steps.length === 0 && artifacts.length === 0) continue;
    const parts = [];
    if (steps.length > 0) {
      parts.push(
        steps.slice(-8).map((s) => {
          const arg = s.name === "run_terminal"
            ? String(s.arguments?.command || "").slice(0, 60)
            : s.arguments?.path || s.arguments?.slug || s.arguments?.query || "";
          return `${s.name}(${arg})=${s.status}`;
        }).join(", ")
      );
    }
    if (artifacts.length > 0) {
      parts.push(`delivered: ${artifacts.map((a) => a.path || a.name).join(", ")}`);
    }
    lines.push(`- ${parts.join(" | ")}`);
  }
  return lines.length > 0
    ? `\n\n<recent_tool_history>\n(Internal context only — never repeat or echo these tags in replies)\n${lines.join("\n")}\n</recent_tool_history>`
    : "";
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

function compactWorkingMessages(messages) {
  let totalChars = 0;
  for (const m of messages) {
    totalChars += typeof m.content === "string" ? m.content.length : JSON.stringify(m.content || "").length;
  }
  if (totalChars <= COMPACTION_CHAR_THRESHOLD) return;

  const toolIndices = [];
  for (let i = 0; i < messages.length; i++) {
    if (messages[i].role === "tool") toolIndices.push(i);
  }
  const keepRecentCount = 8;
  const compactCount = Math.max(0, toolIndices.length - keepRecentCount);
  for (let k = 0; k < compactCount; k++) {
    const idx = toolIndices[k];
    const msg = messages[idx];
    if (typeof msg.content === "string" && msg.content.length > 700) {
      msg.content = `${msg.content.slice(0, 600)}\n...[compacted older tool output; original ${msg.content.length} chars; re-run tool if needed]`;
    }
  }
}

function normalizeQuestionsPayload(args) {
  const title = String(args?.title || "Quick question").trim();
  let rawList = Array.isArray(args?.questions) ? args.questions : [];
  if (rawList.length === 0 && args?.question) {
    rawList = [
      {
        id: args.id || "q_0",
        question: args.question,
        multiSelect: args.multiSelect ?? args.multi_select ?? args.multiple,
        allowOther: args.allowOther ?? args.allow_other,
        options: args.options || args.choices || [],
      },
    ];
  }
  const questions = rawList.slice(0, 6).map((q, idx) => {
    const rawOpts = Array.isArray(q?.options) ? q.options : (Array.isArray(q?.choices) ? q.choices : []);
    const options = rawOpts.slice(0, 8).map((opt) => {
      if (typeof opt === "string") {
        const isRec = /\(recommended\)/i.test(opt);
        return { label: opt.replace(/\s*\(recommended\)\s*/gi, "").trim(), description: "", recommended: isRec };
      }
      return {
        label: String(opt?.label || opt?.title || opt?.text || opt?.name || "").trim(),
        description: String(opt?.description || opt?.desc || opt?.detail || "").trim(),
        recommended: Boolean(opt?.recommended || opt?.isRecommended),
      };
    }).filter((o) => o.label);
    return {
      id: String(q?.id || `q_${idx}`).trim(),
      question: String(q?.question || q?.prompt || q?.text || "").trim(),
      multiSelect: Boolean(q?.multiSelect || q?.multi_select || q?.multiple),
      allowOther: q?.allowOther !== false && q?.allow_other !== false,
      options,
    };
  }).filter((q) => q.question && q.options.length > 0);
  return { title, questions };
}

function normalizePlanSteps(rawSteps, prevSteps = []) {
  const validStatuses = new Set(["pending", "in_progress", "done", "skipped", "failed"]);
  const prevByTitle = new Map(
    (Array.isArray(prevSteps) ? prevSteps : []).map((p) => [String(p?.title || "").toLowerCase(), p])
  );
  const now = new Date().toISOString();
  return (Array.isArray(rawSteps) ? rawSteps : []).slice(0, 20).map((s, idx) => {
    const title = String(s?.title || s || "").trim();
    const status = validStatuses.has(s?.status) ? s.status : "pending";
    const prev = prevByTitle.get(title.toLowerCase());
    return {
      id: s?.id || prev?.id || `step_${idx}`,
      title,
      status,
      note: s?.note ? String(s.note).trim().slice(0, 220) : "",
      startedAt: prev?.startedAt || (status === "in_progress" ? now : null),
      completedAt: status === "done" || status === "skipped" || status === "failed" ? (prev?.completedAt || now) : null,
    };
  }).filter((s) => s.title);
}

function buildLivePlanAnchorMessage(plan = []) {
  if (!Array.isArray(plan) || plan.length === 0) return null;
  const doneCount = plan.filter((s) => s.status === "done").length;
  const remaining = plan.filter((s) => s.status === "pending" || s.status === "in_progress");
  if (remaining.length === 0) return null;
  const lines = plan.map((s, i) => `${i + 1}. [${s.status}] ${s.title}${s.note ? ` — ${s.note}` : ""}`).join("\n");
  return {
    role: "system",
    __ephemeralAnchor: true,
    content: `<live_plan_state completed="${doneCount}/${plan.length}">\n${lines}\nKeep executing the current in_progress step, verify your work, and call update_plan as each step finishes before moving to the next.\n</live_plan_state>`,
  };
}

async function runInternalChatTurn({ modelId, messages, tools, sampling, thinkingEffort, signal, onTextChunk, onReasoningChunk }) {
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
  if (thinkingEffort && thinkingEffort !== "auto" && thinkingEffort !== "off") {
    payload.reasoning_effort = thinkingEffort;
  }
  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = "auto";
  }

  const turnController = new AbortController();
  let stallTimedOut = false;
  let stallTimer = null;

  const resetStallTimer = () => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      stallTimedOut = true;
      try { turnController.abort(); } catch {}
    }, STREAM_STALL_TIMEOUT_MS);
  };

  const onParentAbort = () => {
    try { turnController.abort(); } catch {}
  };
  signal?.addEventListener?.("abort", onParentAbort, { once: true });
  resetStallTimer();

  try {
    const fakeReq = new Request("http://127.0.0.1/api/dashboard/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(payload),
      signal: turnController.signal,
    });

    const response = await handleChat(fakeReq, null, { skipApiKeyCheck: true });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      const parsedErr = safeParse(errText, null);
      const msg = parsedErr
        ? textValue(parsedErr.error?.message || parsedErr.error || parsedErr.message)
        : errText.slice(0, 300);
      const err = new Error(msg || `Request failed (HTTP ${response.status})`);
      err.httpStatus = response.status;
      throw err;
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await response.json();
      if (data?.error) throw new Error(textValue(data.error));
      const choice = data?.choices?.[0] || {};
      const msgObj = choice.message || {};
      const reasoning = textValue(msgObj.reasoning_content || "");
      const text = textValue(msgObj.content || data?.output_text || "");
      if (reasoning && onReasoningChunk) onReasoningChunk(reasoning, reasoning);
      if (text && onTextChunk) onTextChunk(text, text);
      return {
        text,
        reasoning,
        toolCalls: Array.isArray(msgObj.tool_calls) ? msgObj.tool_calls : [],
        finishReason: choice.finish_reason || "stop",
        usage: data?.usage || null,
      };
    }

    const reader = response.body?.getReader();
    if (!reader) return { text: "", reasoning: "", toolCalls: [], finishReason: "stop", usage: null };

    const decoder = new TextDecoder();
    let buffer = "";
    let fullText = "";
    let fullReasoning = "";
    let finishReason = null;
    let usage = null;
    const toolCallsAcc = [];

    while (true) {
      if (signal?.aborted) {
        try { await reader.cancel(); } catch {}
        const err = new Error("Aborted");
        err.name = "AbortError";
        throw err;
      }
      const { value, done } = await reader.read();
      resetStallTimer();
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
          if (chunk.usage) usage = chunk.usage;
          const fr = chunk.choices?.[0]?.finish_reason;
          if (fr) finishReason = fr;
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
          if (obj?.usage) usage = obj.usage;
          const fr = obj?.choices?.[0]?.finish_reason;
          if (fr) finishReason = fr;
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

    if (buffer.trim().startsWith("data:")) {
      const dataStr = buffer.trim().slice(5).trim();
      if (dataStr && dataStr !== "[DONE]") {
        const chunk = safeParse(dataStr, null);
        if (chunk && !chunk.error) {
          if (chunk.usage) usage = chunk.usage;
          const deltaCalls = chunk.choices?.[0]?.delta?.tool_calls || chunk.choices?.[0]?.message?.tool_calls;
          if (deltaCalls) mergeToolCallDeltas(toolCallsAcc, deltaCalls);
          const piece = readAssistantText(chunk);
          if (piece) {
            fullText += piece;
            if (onTextChunk) onTextChunk(piece, fullText);
          }
        }
      }
    }

    return {
      text: fullText,
      reasoning: fullReasoning,
      toolCalls: toolCallsAcc.filter((tc) => tc?.function?.name),
      finishReason: finishReason || "stop",
      usage,
    };
  } catch (err) {
    if (stallTimedOut && !signal?.aborted) {
      const timeoutErr = new Error(`Upstream stream stalled for ${Math.round(STREAM_STALL_TIMEOUT_MS / 1000)}s`);
      timeoutErr.isStallTimeout = true;
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (stallTimer) clearTimeout(stallTimer);
    signal?.removeEventListener?.("abort", onParentAbort);
  }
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

async function runSelfImprovementReview({ requestModel, lastUserText, runContent, steps = [], existingCustomSkills = [], existingMemories = [] }) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const stepDigest = steps.slice(-14).map((s) => {
      const arg = s.name === "run_terminal"
        ? String(s.arguments?.command || "").slice(0, 80)
        : s.arguments?.path || s.arguments?.slug || s.arguments?.query || "";
      const errNote = s.status === "error" ? ` ERR:${JSON.stringify(s.output || "").slice(0, 120)}` : "";
      return `- ${s.name}(${arg}) -> ${s.status}${errNote}`;
    }).join("\n");
    const customSkillsList = existingCustomSkills.length > 0
      ? existingCustomSkills.map((s) => `- ${s.slug}: ${s.description}`).join("\n")
      : "(none yet)";
    const memKeys = existingMemories.slice(0, 20).map((m) => `- ${m.key}: ${String(m.content || "").slice(0, 80)}`).join("\n") || "(none)";

    const reviewPrompt = [
      "You are the Hermes Self-Improvement Reviewer. Decide if this completed run uncovered a GENUINELY REUSABLE engineering lesson, project convention, error fix, workflow, or persistent user preference worth saving for future chats.",
      "Rules:",
      "- If this was trivial Q&A or nothing reusable was learned, return {\"shouldLearn\":false}.",
      "- Prefer patching an existing custom skill if one matches the topic; otherwise create a concise reusable skill (kebab-case slug) or save a short memory for personal preferences/rules.",
      "- Keep skill bullets ultra-concrete (exact paths, commands, pitfalls, fixes).",
      "- Return STRICT JSON ONLY, no markdown fences, matching:",
      "{\"shouldLearn\":boolean,\"action\":\"none\"|\"patch_skill\"|\"create_skill\"|\"save_memory\",\"slug\":\"kebab-case\",\"name\":\"Title\",\"description\":\"One sentence\",\"append\":\"### Learned\\n- ...\",\"content\":\"# Title\\n...\",\"memoryKey\":\"key\",\"memoryContent\":\"fact\",\"note\":\"short 1-line summary\"}",
      `\nExisting custom skills:\n${customSkillsList}`,
      `\nExisting memories:\n${memKeys}`,
      `\nUser request:\n${String(lastUserText || "").slice(0, 600)}`,
      `\nExecuted steps:\n${stepDigest || "(none)"}`,
      `\nAssistant outcome:\n${String(runContent || "").slice(0, 900)}`,
    ].join("\n");

    const fakeReq = new Request("http://127.0.0.1/api/dashboard/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: requestModel,
        stream: false,
        temperature: 0.2,
        max_tokens: 500,
        messages: [
          { role: "system", content: "Return strictly valid compact JSON only." },
          { role: "user", content: reviewPrompt },
        ],
      }),
      signal: controller.signal,
    });

    const response = await handleChat(fakeReq, null, { skipApiKeyCheck: true }).finally(() => clearTimeout(timer));
    if (!response.ok) return null;
    const rawText = await response.text();
    const outer = safeParse(rawText, null);
    const contentText = outer?.choices?.[0]?.message?.content || outer?.content?.[0]?.text || rawText;
    const jsonMatch = /\{[\s\S]*\}/.exec(String(contentText || ""));
    if (!jsonMatch) return null;
    const decision = safeParse(jsonMatch[0], null);
    if (!decision || !decision.shouldLearn || decision.action === "none") return null;

    if (decision.action === "patch_skill" || decision.action === "create_skill") {
      if (!decision.slug && !decision.name) return null;
      const saved = patchAgentSkill({
        slug: decision.slug || decision.name,
        name: decision.name,
        description: decision.description,
        append: decision.action === "patch_skill" ? (decision.append || decision.content) : undefined,
        content: decision.action === "create_skill" ? (decision.content || decision.append) : undefined,
        source: "self-learned",
      });
      return {
        skillsDirty: true,
        memoryDirty: false,
        selfImprovement: {
          action: saved.action === "patched" ? "patch_skill" : "create_skill",
          slug: saved.slug,
          name: saved.name,
          version: saved.version,
          label: `Self-improvement review: Skill '${saved.slug}' ${saved.action}`,
          detail: decision.note || saved.description,
        },
      };
    }

    if (decision.action === "save_memory" && decision.memoryContent) {
      const mem = saveMemory({
        key: decision.memoryKey || `learned_${Date.now()}`,
        content: decision.memoryContent,
        tags: ["self-learned"],
      });
      return {
        skillsDirty: false,
        memoryDirty: true,
        selfImprovement: {
          action: "save_memory",
          key: mem.key,
          label: `Self-improvement review: Memory '${mem.key}' saved`,
          detail: decision.note || mem.content,
        },
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function serializeRunSnapshot(run) {
  if (!run) return null;
  return {
    runId: run.runId,
    sessionId: run.sessionId,
    assistantMessageId: run.assistantMessageId,
    status: run.status,
    statusNote: run.statusNote || "",
    mode: run.mode,
    planMode: run.planMode,
    turnCount: run.turnCount || 0,
    startedAt: run.startedAt,
    content: run.content,
    blocks: run.blocks,
    plan: run.plan,
    steps: run.steps,
    artifacts: run.artifacts,
    sources: run.sources,
    modeSwitchSuggestion: run.modeSwitchSuggestion || null,
    selfImprovement: run.selfImprovement || null,
    usage: run.usage,
    pendingApproval: run.pendingApproval,
    pendingQuestion: run.pendingQuestion,
    pendingPlanApproval: run.pendingPlanApproval,
    steerQueueCount: run.steerQueue?.length || 0,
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
  run.statusNote = "";
  run.emitter.emit("update", serializeRunSnapshot(run));
  resolver(clean);
  return { ok: true, decision: clean };
}

export function answerRunQuestion(runId, answers, skipped = false) {
  const run = RUNS_MAP.get(runId);
  if (!run || !run.questionResolver) return { ok: false, error: "No pending question" };
  const resolver = run.questionResolver;
  run.questionResolver = null;
  run.pendingQuestion = null;
  run.statusNote = "";
  run.emitter.emit("update", serializeRunSnapshot(run));
  resolver({ skipped: Boolean(skipped), answers: answers && typeof answers === "object" ? answers : {} });
  return { ok: true };
}

export function decideRunPlan(runId, decision, feedback = "", editedSteps = null) {
  const run = RUNS_MAP.get(runId);
  if (!run || !run.planApprovalResolver) return { ok: false, error: "No pending plan approval" };
  const clean = decision === "approve" ? "approve" : "revise";
  const resolver = run.planApprovalResolver;
  run.planApprovalResolver = null;
  run.pendingPlanApproval = null;
  run.statusNote = "";
  const normalizedEdited = Array.isArray(editedSteps) && editedSteps.length > 0
    ? normalizePlanSteps(editedSteps, run.plan)
    : null;
  if (clean === "approve" && normalizedEdited) {
    run.plan = normalizedEdited;
  }
  run.emitter.emit("update", serializeRunSnapshot(run));
  resolver({ decision: clean, feedback: String(feedback || "").trim(), editedSteps: normalizedEdited });
  return { ok: true, decision: clean };
}

export function steerChatRun(runId, text) {
  const run = RUNS_MAP.get(runId);
  if (!run || run.status !== "running") return { ok: false, error: "Run is not active" };
  const clean = String(text || "").trim();
  if (!clean) return { ok: false, error: "Message is required" };
  run.steerQueue.push({ id: createUuidV4(), text: clean, createdAt: new Date().toISOString() });
  run.statusNote = "Guidance queued for next step";
  run.emitter.emit("update", serializeRunSnapshot(run));
  return { ok: true, queued: run.steerQueue.length };
}

export function stopChatRun(runId) {
  const run = RUNS_MAP.get(runId);
  if (!run) return { ok: false, error: "Run not found" };
  run.userAborted = true;
  if (run.approvalResolver) {
    const r = run.approvalResolver;
    run.approvalResolver = null;
    run.pendingApproval = null;
    r("reject");
  }
  if (run.questionResolver) {
    const r = run.questionResolver;
    run.questionResolver = null;
    run.pendingQuestion = null;
    r({ skipped: true, aborted: true, answers: {} });
  }
  if (run.planApprovalResolver) {
    const r = run.planApprovalResolver;
    run.planApprovalResolver = null;
    run.pendingPlanApproval = null;
    r({ decision: "aborted", feedback: "" });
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
  tools = [],
  sampling = {},
  planMode = false,
  thinkingEffort = "auto",
  autoApproveAll = false,
  alwaysAllowedTools = {},
  ip = "",
}) {
  const safeSessionId = isValidUuidV4(sessionId) ? sessionId.toLowerCase() : createUuidV4();
  stopSessionActiveRun(safeSessionId);

  const runId = createUuidV4();
  const assistantMessageId = createUuidV4();
  const effectiveMode = mode === "agent" ? "agent" : "chat";

  const existing = getChatSession(safeSessionId);
  const rawExistingPlan = Array.isArray(existing?.plan) ? existing.plan : [];
  const carriedPlan = rawExistingPlan.some((s) => s.status === "pending" || s.status === "in_progress")
    ? rawExistingPlan
    : [];

  const assistantMsg = {
    id: assistantMessageId,
    role: "assistant",
    mode: effectiveMode,
    modelName: model.name,
    content: "",
    blocks: [],
    plan: carriedPlan,
    steps: [],
    artifacts: [],
    sources: [],
    modeSwitchSuggestion: null,
    selfImprovement: null,
    usage: null,
    createdAt: new Date().toISOString(),
    status: "streaming",
  };

  const fullSession = saveChatSession({
    ...(existing || {}),
    ...(sessionMeta || {}),
    id: safeSessionId,
    mode: effectiveMode,
    planMode: Boolean(planMode),
    thinkingEffort,
    plan: carriedPlan,
    providerId: model.providerId || existing?.providerId || "",
    providerName: model.providerName || existing?.providerName || "",
    modelId: model.id || existing?.modelId || "",
    modelName: model.name || existing?.modelName || "",
    messages: [...baseMessages, assistantMsg],
    updatedAt: new Date().toISOString(),
  });

  const run = {
    runId,
    sessionId: safeSessionId,
    assistantMessageId,
    status: "running",
    statusNote: "",
    mode: effectiveMode,
    planMode: Boolean(planMode),
    planApproved: false,
    turnCount: 0,
    startedAt: Date.now(),
    userAborted: false,
    content: "",
    blocks: [],
    plan: [...carriedPlan],
    steps: [],
    artifacts: [],
    sources: [],
    modeSwitchSuggestion: null,
    selfImprovement: null,
    usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    pendingApproval: null,
    approvalResolver: null,
    pendingQuestion: null,
    questionResolver: null,
    pendingPlanApproval: null,
    planApprovalResolver: null,
    steerQueue: [],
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
  run.emitter.setMaxListeners(40);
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
              sources: run.sources,
              modeSwitchSuggestion: run.modeSwitchSuggestion || null,
              selfImprovement: run.selfImprovement || null,
              usage: run.usage,
              status: run.status === "running" ? "streaming" : run.status,
            }
          : m
      );
      saveChatSession({
        ...latest,
        plan: run.plan,
        messages: updatedMsgs,
        updatedAt: new Date().toISOString(),
      });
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
    if (effectiveMode === "chat" && toolName === "write_file") return Promise.resolve("approve");
    if (!APPROVAL_REQUIRED_TOOLS.has(toolName)) return Promise.resolve("approve");
    if (run.alwaysAllowed[toolName]) return Promise.resolve("approve");
    if (run.autoApproveAll && !ALWAYS_PROMPT_UNLESS_EXPLICIT.has(toolName)) return Promise.resolve("approve");
    return new Promise((resolve) => {
      run.approvalResolver = resolve;
      run.pendingApproval = { id: createUuidV4(), toolName, args };
      run.statusNote = `Waiting for approval: ${toolName}`;
      emitUpdate(true);
    });
  };

  const requestUserAnswers = (payload) => {
    return new Promise((resolve) => {
      run.questionResolver = resolve;
      run.pendingQuestion = { id: createUuidV4(), ...payload };
      run.statusNote = "Waiting for your answer";
      emitUpdate(true);
    });
  };

  const requestPlanApproval = (payload) => {
    return new Promise((resolve) => {
      run.planApprovalResolver = resolve;
      run.pendingPlanApproval = { id: createUuidV4(), ...payload };
      run.statusNote = "Waiting for plan approval";
      emitUpdate(true);
    });
  };

  const mergeSources = (incoming) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    const seen = new Set(run.sources.map((s) => s.url));
    const added = [];
    for (const item of incoming) {
      if (item?.url && !seen.has(item.url)) {
        seen.add(item.url);
        added.push({
          title: String(item.title || item.url).slice(0, 140),
          url: String(item.url),
          snippet: String(item.snippet || "").slice(0, 200),
        });
      }
    }
    if (added.length > 0) {
      run.sources = [...run.sources, ...added].slice(0, 24);
    }
  };

  const executeTurnWithRetry = async (params) => {
    let lastErr = null;
    for (let attempt = 1; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
      if (run.userAborted || run.controller.signal.aborted) {
        const abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      try {
        if (attempt > 1) {
          run.statusNote = `Retrying upstream (${attempt}/${MAX_TRANSIENT_RETRIES})...`;
          emitUpdate(false);
        } else if (run.statusNote) {
          run.statusNote = "";
          emitUpdate(false);
        }
        const res = await runInternalChatTurn(params);
        if (!res.text && !res.reasoning && (!res.toolCalls || res.toolCalls.length === 0) && attempt < MAX_TRANSIENT_RETRIES) {
          const emptyErr = new Error("Empty stream response from upstream");
          throw emptyErr;
        }
        if (res.usage) {
          const pt = Number(res.usage.prompt_tokens || res.usage.input_tokens || 0);
          const ct = Number(res.usage.completion_tokens || res.usage.output_tokens || 0);
          run.usage = {
            promptTokens: pt || run.usage.promptTokens,
            completionTokens: (run.usage.completionTokens || 0) + ct,
            totalTokens: (pt || run.usage.promptTokens) + ((run.usage.completionTokens || 0) + ct),
          };
        }
        run.statusNote = "";
        return res;
      } catch (err) {
        lastErr = err;
        if (run.userAborted || run.controller.signal.aborted) throw err;
        if (!isRetryableError(err) || attempt >= MAX_TRANSIENT_RETRIES) throw err;
        const waitMs = attempt === 1 ? 2000 : attempt === 2 ? 5000 : 10000;
        run.statusNote = `Upstream hiccup, retrying in ${Math.round(waitMs / 1000)}s (${attempt}/${MAX_TRANSIENT_RETRIES})...`;
        emitUpdate(false);
        await sleep(waitMs, run.controller.signal);
      }
    }
    throw lastErr || new Error("Upstream request failed");
  };

  (async () => {
    try {
      const isAgent = effectiveMode === "agent";
      const hasTools = Array.isArray(tools) && tools.length > 0;
      const { dir: workspaceDir } = getSessionDir(safeSessionId);
      const workspaceFiles = hasTools ? listWorkspaceFiles(safeSessionId) : [];
      const workspaceContext = isAgent
        ? `\n\n<workspace_environment>\nSession Workspace Directory (absolute VPS path): ${workspaceDir}\nCurrent workspace files (${workspaceFiles.length}): ${workspaceFiles.length > 0 ? workspaceFiles.slice(0, 40).map((f) => `${f.path} (${formatFileSize(f.size)})`).join(", ") : "(empty)"}\nAll workspace tools (read_file, write_file, patch_file, list_files, send_file, move_file, archive_files) operate relative to ${workspaceDir}. send_file also accepts absolute VPS paths to copy and deliver files safely into chat.\n</workspace_environment>`
        : hasTools && workspaceFiles.length > 0
          ? `\n\n<session_files>\nUploaded/created files in this session (${workspaceFiles.length}): ${workspaceFiles.slice(0, 30).map((f) => `${f.path} (${formatFileSize(f.size)})`).join(", ")}\nUse read_file(path) to inspect text/code/PDF/DOCX/XLSX/PPTX/ZIP files.\n</session_files>`
          : "";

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

      const allSkills = hasTools ? listAgentSkills() : [];
      const skillsList = isAgent
        ? allSkills
        : allSkills.filter((s) => !Array.isArray(s.modes) || s.modes.includes("chat"));
      const memList = hasTools ? listMemories() : [];
      const learnedSkills = hasTools ? findRelevantLearnedSkills(lastUserText, 3) : [];
      const learnedSkillsBlock = learnedSkills.length > 0
        ? `\n\n<learned_skills>\nRelevant skills learned from past sessions (apply automatically when helpful):\n${learnedSkills.map((sk) => `### ${sk.slug} (${sk.name})\n${String(sk.content || "").slice(0, 900)}`).join("\n\n")}\n</learned_skills>`
        : "";
      const recentToolHistory = hasTools ? buildRecentToolHistorySummary(baseMessages) : "";
      const skillsCatalog = skillsList.length > 0
        ? `\n\n<available_skills>\nProgressive Disclosure: Scan this catalog before starting a task. Whenever the user's request matches a skill's description, AUTOMATICALLY call read_skill(slug) first to load its full instructions on-demand and follow them.\n${skillsList.map((s) => `- ${s.slug} (${s.name}): ${s.description || "Custom skill"}`).join("\n")}\n</available_skills>`
        : "";
      const memSummary = memList.length > 0
        ? `\n\n<persistent_memory>\n${memList.slice(0, 12).map((m) => `- [${m.key}]: ${m.content}`).join("\n")}\n</persistent_memory>`
        : "";
      const activePlanSummary = isAgent && carriedPlan.length > 0
        ? `\n\n<active_session_plan>\n${carriedPlan.map((p, i) => `${i + 1}. [${p.status}] ${p.title}${p.note ? ` (${p.note})` : ""}`).join("\n")}\n</active_session_plan>`
        : "";
      const planModePrompt = isAgent && run.planMode
        ? `\n\n<plan_mode_active>\nPlan Mode is ON and strictly enforced. Mutating tools (write_file, patch_file, delete_file, run_terminal, install_package, etc.) are blocked until the user approves your plan.\n1. First inspect what you need with read-only tools and call ask_user if key requirements or design choices are ambiguous.\n2. Then call propose_plan(title, summary, steps) to present a concrete, ordered execution plan.\n3. Once approved, execute the plan step-by-step right away and update live progress with update_plan (pending -> in_progress -> done) as you complete each step.\n</plan_mode_active>`
        : "";
      const thinkingHint = thinkingEffort === "off"
        ? "\nRespond directly and concisely without verbose internal reasoning."
        : "";
      const customSys = sampling?.systemPrompt?.trim() ? `\n\nUser Custom System Instructions:\n${sampling.systemPrompt.trim()}` : "";

      const convMsgs = baseMessages.map((m) => ({
        role: m.role,
        content: m.role === "user"
          ? buildUserContent(m, safeSessionId)
          : hasTools
            ? buildPreviousAssistantContent(m)
            : textValue(m.content),
      }));

      const workingMessages = isAgent
        ? [
            {
              role: "system",
              content: `You are a Claude/Hermes-class autonomous AI Agent inside JakyRouter Playground with full VPS terminal access (run_terminal with optional cwd and background=true for >60s jobs), inline code execution (run_code), background job monitoring (process_status, stop_process), git inspection (git_tool), VPS services & health (check_services, vps_info), interactive clarifying questions (ask_user), plan proposals (propose_plan), live task checklist (update_plan), persistent memory (save_memory, search_memory), workspace file tools (list_files, grep_search, read_file, write_file, create_folder, patch_file, move_file, archive_files, unarchive_file, delete_file, send_file), live web preview (preview_web with either static HTML path OR live running localhost port), visual tools (generate_svg, generate_image), HTTP REST client (http_request), live web_search & web_fetch, self-improving skills manager (list_skills, read_skill, install_skill, patch_skill), router_status, calculator, and clock.${workspaceContext}${skillsCatalog}${learnedSkillsBlock}${memSummary}${activePlanSummary}${recentToolHistory}${planModePrompt}${explicitSkillContext}${thinkingHint}${customSys}\n\nOperating workflow (Claude-grade execution):\n1. Explore in parallel: batch independent read-only tool calls (read_file, list_files, grep_search, web_search, git_tool) in the same turn to gather context fast.\n2. Clarify before guessing: whenever requirements, architecture, stack, or design choices have meaningful trade-offs, ALWAYS call ask_user (1-4 concise structured questions with option descriptions and recommended: true on the strongest default) instead of plain-text A/B lists.\n3. Disciplined Live Plan Execution: for any multi-step task (3+ steps), publish a concrete ordered checklist with update_plan at the start (step 1 = in_progress), execute step-by-step, verify each milestone (syntax/build/tests/health check), and call update_plan right after each step completes (done + next in_progress). Never finish with pending/in_progress steps left dangling or unresolved build/test errors.\n4. Inline Media & Document Delivery: whenever you deliver media (images, video, audio) or documents (PDF, DOCX, XLSX, PPTX, MD, HTML, ZIP, SVG) via send_file, generate_image, generate_svg, or write_file(deliver=true), they appear inline right at that point in the conversation — so call them exactly where they make the most sense in your explanation.\n5. Long jobs & live apps: use background=true on run_terminal for >60s commands or dev servers (avoid ports 20127/20128), verify alive=true and real detectedPorts via process_status (fix & relaunch if crashed), then call preview_web({ port, title }). For static apps, write files and call preview_web({ path: "index.html" }).\n6. Continuous learning: when you discover a reusable codebase fix or user convention, update or create a skill via patch_skill.\n7. Output quality: crisp Markdown (LaTeX $...$ / $$...$$, Mermaid diagrams, tables, fenced code blocks). Never echo internal XML tags.`,
            },
            ...convMsgs,
          ]
        : hasTools
          ? [
              {
                role: "system",
                content: `You are a Claude-class conversational AI assistant inside JakyRouter Playground with live web search & page reading (web_search, web_fetch), interactive clarifying questions (ask_user), smart mode escalation (suggest_agent_mode), interactive Artifacts (preview_web, generate_svg, write_file, send_file), workspace file & folder tools (list_files, read_file, create_folder, patch_file, move_file, delete_file, archive_files, unarchive_file), skills (list_skills, read_skill), persistent memory (search_memory, save_memory), calculator, and current_time.${workspaceContext}${skillsCatalog}${learnedSkillsBlock}${memSummary}${recentToolHistory}${explicitSkillContext}${thinkingHint}${customSys}\n\nGuidelines:\n1. Use web_search (and web_fetch when deeper verification helps) for recent events, docs, prices, benchmarks, or anything requiring up-to-date facts; sources automatically display as rich citation cards after your reply.\n2. When the user asks for something that requires Agent-only capabilities (running shell/VPS commands, starting a live frontend/backend dev server, installing npm/pip packages, running code/tests, checking git/PM2/VPS services, or router_status), call suggest_agent_mode(reason, capabilities, suggestedPrompt) so the user gets a 1-click prompt to switch to Agent mode and run it immediately.\n3. Interactive Q&A (Claude-style): Whenever requirements, preferences, style, scope, or choices are ambiguous or offer multiple directions, ALWAYS call ask_user with structured clickable options (clear labels, short descriptions, and recommended: true on the best option) instead of writing plain-text A/B lists.\n4. For interactive web apps, slide decks, or diagrams, use preview_web or generate_svg. Ordinary workspace file writes do not need deliver=true.\n5. Format replies in crisp Markdown (LaTeX math $...$ / $$...$$, Mermaid diagrams, tables, callouts, fenced code blocks). Never emit internal XML context tags in replies.`,
              },
              ...convMsgs,
            ]
          : [
              ...(sampling?.systemPrompt?.trim() || thinkingHint
                ? [{ role: "system", content: `${sampling?.systemPrompt?.trim() || ""}${thinkingHint}`.trim() }]
                : []),
              ...convMsgs,
            ];

      let lengthContinuations = 0;
      let completionGateNudges = 0;

      const pushInlineArtifactBlock = (artifact) => {
        if (!artifact) return;
        const artKey = artifact.path || artifact.id || artifact.name;
        const existsIdx = run.artifacts.findIndex((a) => (a.path || a.id || a.name) === artKey);
        if (existsIdx >= 0) run.artifacts[existsIdx] = artifact;
        else run.artifacts = [...run.artifacts, artifact];

        const existingBlkIdx = run.blocks.findIndex(
          (b) => b.type === "artifact" && (b.artifact?.path || b.artifact?.id || b.artifact?.name) === artKey
        );
        if (existingBlkIdx >= 0) {
          run.blocks[existingBlkIdx] = { ...run.blocks[existingBlkIdx], artifact };
          run.blocks = [...run.blocks];
        } else {
          run.blocks = [...run.blocks, { id: createUuidV4(), type: "artifact", artifact }];
        }
      };

      while (!run.userAborted && !run.controller.signal.aborted) {
        if (hasTools) compactWorkingMessages(workingMessages);
        run.turnCount += 1;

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

        const planAnchor = isAgent ? buildLivePlanAnchorMessage(run.plan) : null;
        const turnMessages = planAnchor
          ? [...workingMessages, { role: planAnchor.role, content: planAnchor.content }]
          : workingMessages;

        const turnResult = await executeTurnWithRetry({
          modelId: model.requestModel || model.id,
          messages: turnMessages,
          tools: hasTools ? tools : [],
          sampling,
          thinkingEffort,
          signal: run.controller.signal,
          onReasoningChunk: (_rPiece, fullR) => {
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
            const cleanVisible = hasTools ? stripFallbackXmlToolCalls(visible) : visible;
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
        if (hasTools && toolCalls.length === 0 && finalVisibleRaw.includes("<tool_call>")) {
          toolCalls = parseFallbackXmlToolCalls(finalVisibleRaw);
        }

        const cleanTurnText = hasTools ? stripFallbackXmlToolCalls(finalVisibleRaw) : finalVisibleRaw;
        if (cleanTurnText) {
          const blk = ensureTextBlock();
          blk.content = cleanTurnText;
        }
        run.content = deriveFlatContentFromBlocks(run.blocks);

        if (toolCalls.length === 0 && turnResult.finishReason === "length" && lengthContinuations < 4 && !run.userAborted) {
          lengthContinuations += 1;
          workingMessages.push({ role: "assistant", content: cleanTurnText || "" });
          workingMessages.push({ role: "user", content: "Continue seamlessly from exactly where you left off without repeating previous text." });
          emitUpdate(true);
          continue;
        }

        if (!hasTools || toolCalls.length === 0) {
          if (run.steerQueue.length > 0 && hasTools) {
            const drained = run.steerQueue.splice(0, run.steerQueue.length);
            const combinedSteer = drained.map((s) => s.text).join("\n");
            workingMessages.push({ role: "assistant", content: cleanTurnText || "" });
            workingMessages.push({ role: "user", content: combinedSteer });
            run.blocks = [...run.blocks, { id: createUuidV4(), type: "steer", content: combinedSteer }];
            emitUpdate(true);
            continue;
          }
          if (isAgent && hasTools && !run.userAborted && !run.planMode && completionGateNudges < MAX_COMPLETION_GATE_NUDGES) {
            const unfinishedSteps = (Array.isArray(run.plan) ? run.plan : []).filter(
              (s) => s.status === "pending" || s.status === "in_progress"
            );
            const lastExecStep = [...run.steps].reverse().find((s) =>
              ["run_terminal", "run_tests", "run_code", "patch_file", "write_file"].includes(s.name)
            );
            const hasUnresolvedFailure = lastExecStep && lastExecStep.status === "error";
            if (unfinishedSteps.length > 0 || hasUnresolvedFailure) {
              completionGateNudges += 1;
              const reasons = [];
              if (unfinishedSteps.length > 0) {
                reasons.push(`Unfinished plan steps: ${unfinishedSteps.map((s) => `[${s.status}] ${s.title}`).join("; ")}`);
              }
              if (hasUnresolvedFailure) {
                reasons.push(`Last execution step "${lastExecStep.name}" ended with an error.`);
              }
              workingMessages.push({ role: "assistant", content: cleanTurnText || "" });
              workingMessages.push({
                role: "user",
                content: `[Completion check] ${reasons.join(" ")} Continue executing the remaining work or fix the failure, and update the plan via update_plan (mark completed steps done, or explicitly skipped/failed with a note) before giving your final summary.`,
              });
              run.statusNote = "Completing remaining plan steps...";
              emitUpdate(true);
              continue;
            }
          }
          emitUpdate(true);
          break;
        }

        lengthContinuations = 0;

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

        const executeToolAndRecord = async (tc, parsedArgs, targetToolBlock) => {
          const toolName = tc.function?.name || "";
          const stepRecord = {
            id: tc.id || createUuidV4(),
            name: toolName,
            arguments: parsedArgs,
            status: "running",
            output: undefined,
            durationMs: undefined,
          };
          targetToolBlock.steps = [...targetToolBlock.steps, stepRecord];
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
              pushInlineArtifactBlock(out.artifact);
            }
            if (out.modeSwitchSuggestion) run.modeSwitchSuggestion = out.modeSwitchSuggestion;
            if (Array.isArray(out.plan)) run.plan = normalizePlanSteps(out.plan, run.plan);
            if (Array.isArray(out.sources)) mergeSources(out.sources);
            if (["write_file", "create_folder", "patch_file", "move_file", "archive_files", "unarchive_file", "delete_file", "send_file", "generate_svg", "generate_image", "preview_web", "run_terminal", "run_code", "install_package"].includes(toolName)) {
              run.workspaceDirty = true;
            }
            if (toolName === "install_skill" || toolName === "patch_skill") {
              run.skillsDirty = true;
              const skSlug = toolOutput?.slug || toolOutput?.skill?.slug || parsedArgs?.slug;
              const skAction = toolOutput?.action === "patched" ? "patched" : "created";
              if (skSlug && ok) {
                run.selfImprovement = {
                  action: toolName === "patch_skill" ? "patch_skill" : "create_skill",
                  slug: skSlug,
                  name: toolOutput?.name || toolOutput?.skill?.name || skSlug,
                  version: toolOutput?.version || 1,
                  label: `Self-improvement review: Skill '${skSlug}' ${skAction}`,
                  detail: toolOutput?.description || parsedArgs?.description || "",
                };
              }
            }
            if (toolName === "save_memory") run.memoryDirty = true;
          } catch (toolErr) {
            ok = false;
            toolOutput = { error: textValue(toolErr?.message || toolErr) };
          }

          stepRecord.status = ok ? "done" : "error";
          stepRecord.output = toolOutput;
          stepRecord.durationMs = Date.now() - started;
          targetToolBlock.steps = [...targetToolBlock.steps];
          run.steps = [...run.steps];
          run.blocks = [...run.blocks];
          emitUpdate(true);

          return {
            role: "tool",
            tool_call_id: tc.id || stepRecord.id,
            name: toolName,
            content: typeof toolOutput === "string" ? toolOutput : JSON.stringify(toolOutput),
          };
        };

        let tcIdx = 0;
        while (tcIdx < toolCalls.length) {
          if (run.userAborted || run.controller.signal.aborted) break;

          const parallelBatch = [];
          while (tcIdx < toolCalls.length) {
            const candidate = toolCalls[tcIdx];
            const candName = candidate.function?.name || "";
            if (!PARALLEL_READ_ONLY_TOOLS.has(candName)) break;
            const check = parseToolArgsStrict(candidate.function?.arguments);
            if (!check.ok) break;
            parallelBatch.push({ tc: candidate, args: check.value });
            tcIdx += 1;
          }

          if (parallelBatch.length > 0) {
            let batchToolBlock = run.blocks[run.blocks.length - 1];
            if (!batchToolBlock || batchToolBlock.type !== "tools") {
              batchToolBlock = { id: createUuidV4(), type: "tools", steps: [] };
              run.blocks = [...run.blocks, batchToolBlock];
            }
            const toolMsgs = await Promise.all(
              parallelBatch.map((item) => executeToolAndRecord(item.tc, item.args, batchToolBlock))
            );
            for (const tm of toolMsgs) workingMessages.push(tm);
            continue;
          }

          const tc = toolCalls[tcIdx];
          tcIdx += 1;

          let currentToolBlock = run.blocks[run.blocks.length - 1];
          if (!currentToolBlock || currentToolBlock.type !== "tools") {
            currentToolBlock = { id: createUuidV4(), type: "tools", steps: [] };
            run.blocks = [...run.blocks, currentToolBlock];
          }

          const toolName = tc.function?.name || "";
          const parsedCheck = parseToolArgsStrict(tc.function?.arguments);

          if (!parsedCheck.ok) {
            const badStep = {
              id: tc.id || createUuidV4(),
              name: toolName,
              arguments: { raw: String(tc.function?.arguments || "").slice(0, 400) },
              status: "error",
              output: { error: `Invalid or truncated JSON arguments (${parsedCheck.error}). Please retry with valid JSON.` },
              durationMs: 0,
            };
            currentToolBlock.steps = [...currentToolBlock.steps, badStep];
            run.steps = [...run.steps, badStep];
            run.blocks = [...run.blocks];
            emitUpdate(true);
            workingMessages.push({
              role: "tool",
              tool_call_id: tc.id || badStep.id,
              name: toolName,
              content: JSON.stringify(badStep.output),
            });
            continue;
          }

          const parsedArgs = parsedCheck.value;

          if (toolName === "ask_user") {
            const normalizedQ = normalizeQuestionsPayload(parsedArgs);
            if (normalizedQ.questions.length === 0) {
              workingMessages.push({
                role: "tool",
                tool_call_id: tc.id || createUuidV4(),
                name: toolName,
                content: JSON.stringify({ error: "Provide at least one question with options." }),
              });
              continue;
            }
            const qStep = {
              id: tc.id || createUuidV4(),
              name: toolName,
              arguments: normalizedQ,
              status: "running",
              output: undefined,
              durationMs: undefined,
            };
            currentToolBlock.steps = [...currentToolBlock.steps, qStep];
            run.steps = [...run.steps, qStep];
            run.blocks = [...run.blocks];
            const qStart = Date.now();
            const reply = await requestUserAnswers(normalizedQ);
            qStep.status = reply.aborted ? "rejected" : "done";
            qStep.output = reply;
            qStep.durationMs = Date.now() - qStart;
            currentToolBlock.steps = [...currentToolBlock.steps];
            run.steps = [...run.steps];
            run.blocks = [...run.blocks];
            emitUpdate(true);
            workingMessages.push({
              role: "tool",
              tool_call_id: tc.id || qStep.id,
              name: toolName,
              content: JSON.stringify(reply),
            });
            continue;
          }

          if (toolName === "propose_plan") {
            const planSteps = normalizePlanSteps(parsedArgs?.steps, run.plan);
            const planPayload = {
              title: String(parsedArgs?.title || "Execution Plan").trim(),
              summary: String(parsedArgs?.summary || "").trim(),
              steps: planSteps,
            };
            if (planSteps.length > 0) run.plan = planSteps;
            const pStep = {
              id: tc.id || createUuidV4(),
              name: toolName,
              arguments: planPayload,
              status: "running",
              output: undefined,
              durationMs: undefined,
            };
            currentToolBlock.steps = [...currentToolBlock.steps, pStep];
            run.steps = [...run.steps, pStep];
            run.blocks = [...run.blocks];
            const pStart = Date.now();
            const reply = await requestPlanApproval(planPayload);
            let toolReplyPayload = reply;
            if (reply.decision === "approve") {
              run.planApproved = true;
              run.planMode = false;
              if (Array.isArray(reply.editedSteps) && reply.editedSteps.length > 0) {
                run.plan = reply.editedSteps;
              }
              if (run.plan.length > 0 && !run.plan.some((s) => s.status === "in_progress")) {
                run.plan = run.plan.map((s, idx) => (idx === 0 && s.status === "pending" ? { ...s, status: "in_progress", startedAt: new Date().toISOString() } : s));
              }
              toolReplyPayload = {
                decision: "approve",
                approved: true,
                steps: run.plan.map((s) => ({ title: s.title, status: s.status, note: s.note })),
                activeStep: run.plan.find((s) => s.status === "in_progress")?.title || run.plan[0]?.title || "",
                instruction: "Plan approved by user. Follow the exact approved steps above. Step 1 is now in_progress. Execute immediately step-by-step, calling update_plan as each step completes (done) and the next starts (in_progress) until every step is done.",
              };
            } else if (reply.decision === "revise") {
              run.planApproved = false;
              toolReplyPayload = {
                decision: "revise",
                approved: false,
                feedback: reply.feedback || "",
                instruction: "User requested changes to the plan. Update the plan according to feedback and call propose_plan again before making mutating changes.",
              };
            }
            pStep.status = reply.decision === "approve" ? "done" : "rejected";
            pStep.output = toolReplyPayload;
            pStep.durationMs = Date.now() - pStart;
            currentToolBlock.steps = [...currentToolBlock.steps];
            run.steps = [...run.steps];
            run.blocks = [...run.blocks];
            emitUpdate(true);
            workingMessages.push({
              role: "tool",
              tool_call_id: tc.id || pStep.id,
              name: toolName,
              content: JSON.stringify(toolReplyPayload),
            });
            continue;
          }

          if (isAgent && run.planMode && !run.planApproved && PLAN_MODE_MUTATING_TOOLS.has(toolName)) {
            const blockedStep = {
              id: tc.id || createUuidV4(),
              name: toolName,
              arguments: parsedArgs,
              status: "rejected",
              output: {
                blockedByPlanMode: true,
                error: "Plan Mode is active. Call propose_plan(title, summary, steps) and wait for user approval before running mutating tools.",
              },
              durationMs: 0,
            };
            currentToolBlock.steps = [...currentToolBlock.steps, blockedStep];
            run.steps = [...run.steps, blockedStep];
            run.blocks = [...run.blocks];
            emitUpdate(true);
            workingMessages.push({
              role: "tool",
              tool_call_id: tc.id || blockedStep.id,
              name: toolName,
              content: JSON.stringify(blockedStep.output),
            });
            continue;
          }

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
            currentToolBlock.steps = [...currentToolBlock.steps, rejectedStep];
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

          const toolMsg = await executeToolAndRecord(tc, parsedArgs, currentToolBlock);
          workingMessages.push(toolMsg);
        }

        if (run.steerQueue.length > 0 && !run.userAborted) {
          const drained = run.steerQueue.splice(0, run.steerQueue.length);
          const combinedSteer = drained.map((s) => s.text).join("\n");
          workingMessages.push({ role: "user", content: `[Live user guidance]: ${combinedSteer}` });
          run.blocks = [...run.blocks, { id: createUuidV4(), type: "steer", content: combinedSteer }];
          emitUpdate(true);
        }
      }

      run.blocks = run.blocks.map((b) =>
        b.type === "text" ? { ...b, content: stripInternalContextTags(b.content) } : b
      );
      run.content = stripInternalContextTags(deriveFlatContentFromBlocks(run.blocks) || run.content);
      if (!run.content && run.artifacts.length > 0) {
        const msg = "Delivered file(s) below.";
        run.content = msg;
        run.blocks = [...run.blocks, { id: createUuidV4(), type: "text", content: msg }];
      } else if (!run.content) {
        const msg = run.userAborted ? "(Stopped)" : "(No response content)";
        run.content = msg;
        run.blocks = [...run.blocks, { id: createUuidV4(), type: "text", content: msg }];
      }

      const teachingSignal = /(jangan|selalu|ingat|inget|biasakan|lain kali|remember|always|never|from now on|prefer)/i.test(lastUserText);
      const shouldReviewSelfImprove =
        !run.userAborted &&
        hasTools &&
        !run.selfImprovement &&
        ((isAgent && run.steps.length >= 2) || (teachingSignal && lastUserText.length >= 20));

      if (shouldReviewSelfImprove) {
        run.statusNote = "Self-improvement review...";
        emitUpdate(false);
        const review = await runSelfImprovementReview({
          requestModel: model.requestModel,
          lastUserText,
          runContent: run.content,
          steps: run.steps,
          existingCustomSkills: allSkills.filter((s) => !s.builtin),
          existingMemories: memList,
        });
        if (review?.selfImprovement) {
          run.selfImprovement = review.selfImprovement;
          if (review.skillsDirty) run.skillsDirty = true;
          if (review.memoryDirty) run.memoryDirty = true;
        }
      }

      if (!run.userAborted && Array.isArray(run.plan) && run.plan.length > 0) {
        const hasPending = run.plan.some((s) => s.status === "pending");
        const hasInProgress = run.plan.some((s) => s.status === "in_progress");
        if (hasInProgress && !hasPending) {
          run.plan = run.plan.map((s) => (s.status === "in_progress" ? { ...s, status: "done" } : s));
        }
      }

      run.status = "done";
      run.statusNote = "";
      emitUpdate(true);
    } catch (error) {
      if (run.userAborted) {
        run.content = deriveFlatContentFromBlocks(run.blocks) || run.content || "(Stopped)";
        if (run.blocks.length === 0) {
          run.blocks = [{ id: createUuidV4(), type: "text", content: run.content }];
        }
        run.status = "done";
        run.statusNote = "";
      } else {
        const errText = textValue(error?.message || error);
        run.error = errText;
        run.content = deriveFlatContentFromBlocks(run.blocks) || run.content || `Error: ${errText}`;
        if (run.blocks.length === 0) {
          run.blocks = [{ id: createUuidV4(), type: "text", content: run.content }];
        }
        run.status = "error";
        run.statusNote = "";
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

  return {
    runId,
    sessionId: safeSessionId,
    assistantMessageId,
    session: fullSession,
  };
}
