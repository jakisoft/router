import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BaseExecutor } from "./base.js";
import { MLAI_DEFAULT_MODEL, MLAI_SERVER_URL } from "../config/mlai.js";
import {
  refreshProviderCredentials,
  shouldRefreshCredentials,
} from "../services/oauthCredentialManager.js";

const VALID_MODES = new Set(["ask", "plan", "brief", "guided", "auto"]);
const VALID_EFFORTS = new Set(["low", "medium", "high", "max"]);
const MODEL_EFFORTS = {
  "pixis-opus": ["low", "medium", "high", "max"],
  pixis: ["low", "medium", "high", "max"],
  "pixis-sol": ["low", "medium", "high", "max"],
  "ml-ai-forge": ["low", "medium", "high"],
};
const ALLOWED_IMAGE_MIME = /^image\/(png|jpeg|webp|gif)$/i;
const MAX_PROMPT_CHARS = 29000;
const MAX_IMAGES = 4;

function resolveMlaiBin() {
  const envBin = process.env.CLI_MLAI_BIN?.trim();
  if (envBin) return envBin;

  const isWin = process.platform === "win32";
  const home = os.homedir();
  const nodeBinDir = path.dirname(process.execPath);
  const binName = isWin ? "mlai.cmd" : "mlai";

  const candidates = [
    path.join(nodeBinDir, binName),
    ...(isWin
      ? [
          path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "npm", "mlai.cmd"),
          path.join(home, ".local", "bin", "mlai.cmd"),
        ]
      : [
          path.join(home, ".npm-global", "bin", "mlai"),
          path.join(home, ".local", "bin", "mlai"),
          "/usr/local/bin/mlai",
          "/opt/homebrew/bin/mlai",
          "/usr/bin/mlai",
        ]),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
    }
  }

  return binName;
}

function resolveMlaiHome() {
  const envHome = process.env.CLI_MLAI_HOME?.trim();
  const target = envHome || path.join(os.homedir(), ".9router", "mlai-home");
  fs.mkdirSync(target, { recursive: true, mode: 0o700 });
  return target;
}

function resolveDefaultWorkspaceDir() {
  const envWork = process.env.CLI_MLAI_WORKDIR?.trim();
  const target = envWork || path.join(os.homedir(), ".9router", "mlai-workspace");
  fs.mkdirSync(target, { recursive: true, mode: 0o700 });
  return target;
}

function parseModelAndEffort(rawModel, body) {
  const rawStr = String(rawModel || body?.model || MLAI_DEFAULT_MODEL).trim();
  const suffixMatch = /\(([^()]+)\)\s*$/.exec(rawStr);
  const cleanModel = (suffixMatch ? rawStr.slice(0, suffixMatch.index).trim() : rawStr) || MLAI_DEFAULT_MODEL;
  const suffixEffort = suffixMatch ? suffixMatch[1].trim().toLowerCase() : "";
  const supported = MODEL_EFFORTS[cleanModel];
  if (!supported || supported.length === 0) {
    return { model: cleanModel, effort: null };
  }

  const raw = String(
    body?.reasoning_effort ||
      body?.reasoning?.effort ||
      suffixEffort ||
      process.env.CLI_MLAI_EFFORT ||
      ""
  )
    .trim()
    .toLowerCase();

  if (!raw || raw === "auto" || raw === "none") {
    return { model: cleanModel, effort: null };
  }
  let normalized = raw === "minimal" ? "low" : raw === "xhigh" ? "high" : raw;
  if (!VALID_EFFORTS.has(normalized)) {
    return { model: cleanModel, effort: null };
  }
  if (!supported.includes(normalized)) {
    normalized = normalized === "max" && supported.includes("high") ? "high" : supported[supported.length - 1];
  }
  return { model: cleanModel, effort: normalized };
}

function rpcLine(method, params, id) {
  const payload = { jsonrpc: "2.0", method, params };
  if (id !== undefined) payload.id = id;
  return JSON.stringify(payload) + "\n";
}

function resolveWorkspaceCwd(body, fallbackDir) {
  if (String(process.env.CLI_MLAI_ALLOW_CUSTOM_CWD || "").toLowerCase() !== "true") {
    return fallbackDir;
  }
  const candidates = [
    body?.cwd,
    body?.working_directory,
    body?.workdir,
    body?.workspace,
    body?.metadata?.cwd,
    body?.metadata?.working_directory,
  ].filter((v) => typeof v === "string" && v.trim());

  for (const candidate of candidates) {
    const trimmed = candidate.trim();
    try {
      if (path.isAbsolute(trimmed) && fs.existsSync(trimmed) && fs.statSync(trimmed).isDirectory()) {
        return trimmed;
      }
    } catch {
    }
  }

  return fallbackDir;
}

function buildSafeMlaiEnv({ token, serverUrl, mlaiHome }) {
  const safe = {};
  const allowKeys = [
    "PATH",
    "HOME",
    "USER",
    "LOGNAME",
    "SHELL",
    "LANG",
    "LC_ALL",
    "TERM",
    "TMPDIR",
    "TEMP",
    "TMP",
    "SystemRoot",
    "COMSPEC",
    "APPDATA",
    "LOCALAPPDATA",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "http_proxy",
    "https_proxy",
    "no_proxy",
  ];
  for (const k of allowKeys) {
    if (process.env[k] !== undefined) safe[k] = process.env[k];
  }
  safe.MLAI_TOKEN = token;
  safe.MLAI_SERVER = serverUrl;
  safe.MLAI_KEYCHAIN = "file";
  safe.MLAI_HOME = mlaiHome;
  safe.MLAI_NO_BROWSER = "1";
  return safe;
}

function extractBase64Image(url) {
  if (typeof url !== "string") return null;
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(url.trim());
  if (!match) return null;
  let mimeType = match[1].toLowerCase();
  if (mimeType === "image/jpg") mimeType = "image/jpeg";
  if (!ALLOWED_IMAGE_MIME.test(mimeType)) return null;
  const data = match[2].replace(/\s+/g, "");
  if (!data) return null;
  return { type: "image", mimeType, data };
}

function normalizeMessages(body) {
  if (Array.isArray(body?.messages) && body.messages.length > 0) {
    return body.messages;
  }
  if (typeof body?.prompt === "string" && body.prompt.trim()) {
    return [{ role: "user", content: body.prompt }];
  }
  if (Array.isArray(body?.input) && body.input.length > 0) {
    return body.input.map((item) => {
      if (typeof item === "string") return { role: "user", content: item };
      return { role: item?.role || "user", content: item?.content || item?.text || "" };
    });
  }
  return [];
}

function buildPromptParts(body) {
  const messages = normalizeMessages(body);
  const images = [];
  const entries = [];

  for (const msg of messages) {
    if (!msg) continue;
    const role = String(msg.role || "user");
    const textPieces = [];

    if (typeof msg.content === "string") {
      if (msg.content.trim()) textPieces.push(msg.content.trim());
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (!part) continue;
        if (typeof part === "string") {
          if (part.trim()) textPieces.push(part.trim());
        } else if (part.type === "text" || part.type === "input_text" || part.type === "output_text") {
          const t = String(part.text || part.input_text || "").trim();
          if (t) textPieces.push(t);
        } else if (part.type === "image_url" && images.length < MAX_IMAGES) {
          const img = extractBase64Image(typeof part.image_url === "string" ? part.image_url : part.image_url?.url);
          if (img) images.push(img);
        } else if (part.type === "image" && part.source?.type === "base64" && images.length < MAX_IMAGES) {
          const mimeType = String(part.source.media_type || "").toLowerCase() === "image/jpg"
            ? "image/jpeg"
            : String(part.source.media_type || "").toLowerCase();
          if (ALLOWED_IMAGE_MIME.test(mimeType) && part.source.data) {
            images.push({ type: "image", mimeType, data: String(part.source.data) });
          }
        }
      }
    }

    if (role === "assistant" && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
      for (const tc of msg.tool_calls) {
        const name = tc?.function?.name || tc?.name || "tool";
        const args = tc?.function?.arguments || tc?.arguments || "";
        textPieces.push(`[Tool Call: ${name}(${typeof args === "string" ? args : JSON.stringify(args)})]`);
      }
    }

    const joined = textPieces.join("\n").trim();
    if (!joined) continue;

    if (role === "system" || role === "developer") {
      entries.push(`System instructions:\n${joined}`);
    } else if (role === "assistant") {
      entries.push(`Assistant:\n${joined}`);
    } else if (role === "tool") {
      entries.push(`Tool result:\n${joined}`);
    } else {
      entries.push(messages.length === 1 ? joined : `User:\n${joined}`);
    }
  }

  let promptText = entries.join("\n\n").trim();
  if (!promptText && images.length === 0) {
    promptText = "Hello";
  }
  if (promptText.length > MAX_PROMPT_CHARS) {
    const headLen = Math.floor(MAX_PROMPT_CHARS * 0.25);
    const tailLen = MAX_PROMPT_CHARS - headLen - 40;
    promptText =
      promptText.slice(0, headLen) +
      "\n\n[... earlier context truncated ...]\n\n" +
      promptText.slice(-tailLen);
  }

  const parts = [];
  if (promptText) parts.push({ type: "text", text: promptText });
  for (const img of images) parts.push(img);
  return { parts, promptText, images };
}

function makeChunk(completionId, created, model, delta, finishReason = null, usage = null) {
  const payload = {
    id: completionId,
    object: "chat.completion.chunk",
    created,
    model,
    choices: [
      {
        index: 0,
        delta,
        finish_reason: finishReason,
      },
    ],
  };
  if (usage) payload.usage = usage;
  return "data: " + JSON.stringify(payload) + "\n\n";
}

function pickPermissionOption(options, mode) {
  if (!Array.isArray(options) || options.length === 0) return null;
  if (mode === "auto") {
    return (
      options.find((o) => o?.optionId === "allow-once" || o?.kind === "allow_once") ||
      options[0]
    );
  }
  return (
    options.find((o) => o?.optionId === "reject-once" || o?.kind === "reject_once" || o?.optionId === "skip") ||
    options[options.length - 1]
  );
}

function classifyCliError(message, code = null) {
  const msg = String(message || "");
  if (
    code === -32000 ||
    /sign in|not signed in|expired|revoked|unauthorized|invalid.*token|authentication|401/i.test(msg)
  ) {
    return { status: 401, type: "authentication_error" };
  }
  if (/rate limit|too many requests|quota|credit|limit reached|429/i.test(msg)) {
    return { status: 429, type: "rate_limit_error" };
  }
  return { status: 502, type: "upstream_error" };
}

function mapStreamUsage(rawUsage) {
  if (!rawUsage || typeof rawUsage !== "object") return null;
  const promptTokens = Number(rawUsage.promptTokens ?? rawUsage.prompt_tokens ?? 0);
  const completionTokens = Number(rawUsage.completionTokens ?? rawUsage.completion_tokens ?? 0);
  const totalTokens = Number(rawUsage.totalTokens ?? rawUsage.total_tokens ?? (promptTokens + completionTokens));
  if (!Number.isFinite(totalTokens) || totalTokens <= 0) return null;
  return {
    prompt_tokens: Number.isFinite(promptTokens) ? promptTokens : 0,
    completion_tokens: Number.isFinite(completionTokens) ? completionTokens : 0,
    total_tokens: totalTokens,
  };
}

export class MlaiExecutor extends BaseExecutor {
  constructor() {
    super("mlai", {
      baseUrl: "mlai://acp/stdio",
      format: "openai",
    });
  }

  async refreshCredentials(credentials, log, proxyOptions = null) {
    return refreshProviderCredentials("mlai", credentials, log, proxyOptions);
  }

  needsRefresh(credentials) {
    return shouldRefreshCredentials("mlai", credentials);
  }

  async execute({ model, body, credentials, signal, log }) {
    const token = credentials?.accessToken || credentials?.apiKey || "";
    if (!token) {
      return {
        response: new Response(
          JSON.stringify({
            error: {
              message: "ML.ai Code OAuth token is missing. Connect an ML.ai account first.",
              type: "authentication_error",
            },
          }),
          {
            status: 401,
            headers: { "Content-Type": "application/json" },
          }
        ),
        url: "mlai://acp/stdio",
        headers: {},
        transformedBody: { model },
      };
    }

    const bin = resolveMlaiBin();
    const mlaiHome = resolveMlaiHome();
    const serverUrl = credentials?.providerSpecificData?.serverUrl || MLAI_SERVER_URL;
    const { model: requestedModel, effort } = parseModelAndEffort(model, body);
    const envMode = String(process.env.CLI_MLAI_MODE || "ask").trim().toLowerCase();
    const mode = VALID_MODES.has(envMode) ? envMode : "ask";
    const { parts: promptParts, promptText, images } = buildPromptParts(body);
    const timeoutMs = Math.max(30000, Number(process.env.CLI_MLAI_TIMEOUT_MS) || 300000);

    const defaultWork = resolveDefaultWorkspaceDir();
    const workspaceCwd = resolveWorkspaceCwd(body, defaultWork);

    const childEnv = buildSafeMlaiEnv({ token, serverUrl, mlaiHome });

    const sharedContext = {
      bin,
      mlaiHome,
      workspaceCwd,
      childEnv,
      requestedModel,
      mode,
      effort,
      timeoutMs,
      signal,
      log,
    };

    if (images.length === 0) {
      return this.executePrintStream({ ...sharedContext, promptText });
    }
    return this.executeAcp({ ...sharedContext, promptParts });
  }

  async executePrintStream({
    bin,
    mlaiHome,
    workspaceCwd,
    childEnv,
    requestedModel,
    mode,
    effort,
    promptText,
    timeoutMs,
    signal,
    log,
  }) {
    const completionId = `chatcmpl-mlai-${Date.now().toString(36)}`;
    const created = Math.floor(Date.now() / 1000);
    const encoder = new TextEncoder();
    let sessionId = null;

    const cleanupSession = () => {
      if (sessionId && /^[A-Za-z0-9_-]{1,80}$/.test(sessionId)) {
        try {
          fs.rmSync(path.join(mlaiHome, "sessions", sessionId), { recursive: true, force: true });
        } catch {
        }
      }
    };

    const args = [
      "-p",
      "--mode",
      mode,
      "--model",
      requestedModel,
      "--output-format",
      "stream-json",
    ];
    if (effort) {
      args.push("--effort", effort);
    }

    const transformedBody = {
      model: requestedModel,
      mode,
      ...(effort ? { effort } : {}),
      cwd: workspaceCwd,
    };

    return await new Promise((resolveExecute) => {
      let settled = false;
      let streamStarted = false;
      let streamController = null;
      let finished = false;
      let roleEmitted = false;
      let contentEmitted = false;
      let spawnError = null;
      let stderrText = "";
      let lastUsage = null;
      const pendingChunks = [];

      const enqueueRaw = (str) => {
        const bytes = encoder.encode(str);
        if (streamController) {
          streamController.enqueue(bytes);
        } else {
          pendingChunks.push(bytes);
        }
      };

      const openStreamResponse = () => {
        if (settled) return;
        settled = true;
        streamStarted = true;
        const sseStream = new ReadableStream({
          start(controller) {
            streamController = controller;
            for (const bytes of pendingChunks) {
              controller.enqueue(bytes);
            }
            pendingChunks.length = 0;
            if (finished) {
              controller.close();
            }
          },
        });
        resolveExecute({
          response: new Response(sseStream, {
            status: 200,
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
              Connection: "keep-alive",
            },
          }),
          url: "mlai://cli/stream-json",
          headers: {},
          transformedBody,
        });
      };

      const failBeforeStream = (message) => {
        if (settled) return;
        settled = true;
        const { status, type } = classifyCliError(message);
        resolveExecute({
          response: new Response(
            JSON.stringify({
              error: {
                message: String(message || "ML.ai CLI request failed"),
                type,
              },
            }),
            {
              status,
              headers: { "Content-Type": "application/json" },
            }
          ),
          url: "mlai://cli/stream-json",
          headers: {},
          transformedBody,
        });
      };

      const child = spawn(bin, args, {
        cwd: workspaceCwd,
        env: childEnv,
        stdio: ["pipe", "pipe", "pipe"],
        shell: process.platform === "win32",
      });

      const emitDelta = (text) => {
        if (finished || !text) return;
        if (!roleEmitted) {
          roleEmitted = true;
          enqueueRaw(makeChunk(completionId, created, requestedModel, { role: "assistant", content: "" }));
        }
        contentEmitted = true;
        enqueueRaw(makeChunk(completionId, created, requestedModel, { content: text }));
        if (!streamStarted) {
          openStreamResponse();
        }
      };

      const terminateChild = () => {
        const killTimer = setTimeout(() => {
          if (!child.killed) {
            try {
              child.kill("SIGKILL");
            } catch {
            }
          }
          cleanupSession();
        }, 1500);
        killTimer.unref?.();
      };

      const finish = (errorMessage = null, finishReason = "stop") => {
        if (finished) return;
        finished = true;
        clearTimeout(timeoutTimer);
        signal?.removeEventListener("abort", onAbort);

        if (errorMessage && !streamStarted) {
          terminateChild();
          failBeforeStream(errorMessage);
          return;
        }

        if (errorMessage) {
          if (!roleEmitted) {
            roleEmitted = true;
            enqueueRaw(makeChunk(completionId, created, requestedModel, { role: "assistant", content: "" }));
          }
          enqueueRaw(makeChunk(completionId, created, requestedModel, { content: `Error: ${errorMessage}` }));
        } else if (!roleEmitted) {
          roleEmitted = true;
          enqueueRaw(makeChunk(completionId, created, requestedModel, { role: "assistant", content: "" }));
        }

        enqueueRaw(makeChunk(completionId, created, requestedModel, {}, finishReason, lastUsage));
        enqueueRaw("data: [DONE]\n\n");

        if (!streamStarted) {
          openStreamResponse();
        } else if (streamController) {
          streamController.close();
        }

        terminateChild();
      };

      const onAbort = () => {
        try {
          child.kill("SIGTERM");
        } catch {
        }
        if (!streamStarted) {
          finish("ML.ai CLI request aborted or timed out", "stop");
        } else {
          finish(null, "stop");
        }
      };

      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });

      const timeoutTimer = setTimeout(() => {
        onAbort();
      }, timeoutMs);
      timeoutTimer.unref?.();

      child.on("error", (err) => {
        spawnError = err;
        log?.error?.("MLAI", `Failed to spawn mlai binary (${bin}): ${err.message}`);
        finish(`Failed to start mlai CLI (${bin}): ${err.message}. Install with: npm install -g mlai-code`);
      });

      let buffer = "";
      child.stdout.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        let nl;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;

          let evt;
          try {
            evt = JSON.parse(line);
          } catch {
            continue;
          }

          if (evt.type === "session" && typeof evt.id === "string") {
            sessionId = evt.id;
            continue;
          }

          if ((evt.type === "assistant" || evt.type === "answer") && typeof evt.content === "string" && evt.content) {
            emitDelta(contentEmitted ? `\n\n${evt.content}` : evt.content);
            continue;
          }

          if (evt.type === "error") {
            const msg = evt.content || evt.error || evt.message || "ML.ai error";
            finish(String(msg));
            return;
          }

          if (evt.type === "result") {
            if (typeof evt.sessionId === "string") sessionId = evt.sessionId;
            if (evt.usage) lastUsage = mapStreamUsage(evt.usage);
            if (evt.is_error || evt.subtype === "error" || evt.error) {
              const errMsg = evt.error || evt.text || evt.result || "ML.ai request failed";
              finish(String(errMsg));
              return;
            }
            const finalText = typeof evt.text === "string" ? evt.text : typeof evt.result === "string" ? evt.result : "";
            if (!contentEmitted && finalText) {
              emitDelta(finalText);
            }
            finish(null, "stop");
            return;
          }
        }
      });

      child.stderr.on("data", (chunk) => {
        const text = chunk.toString("utf8");
        if (stderrText.length < 2000) stderrText += text;
        log?.debug?.("MLAI", `stderr: ${text.slice(0, 200)}`);
      });

      child.on("close", (code) => {
        if (!finished) {
          if (code !== 0 && !spawnError) {
            const detail = stderrText.trim().slice(0, 300);
            finish(roleEmitted ? null : detail || `ML.ai CLI exited with code ${code}`);
          } else {
            finish();
          }
        }
        cleanupSession();
      });

      try {
        child.stdin.write(promptText || "Hello");
        child.stdin.end();
      } catch {
      }
    });
  }

  async executeAcp({
    bin,
    mlaiHome,
    workspaceCwd,
    childEnv,
    requestedModel,
    mode,
    effort,
    promptParts,
    timeoutMs,
    signal,
    log,
  }) {
    const completionId = `chatcmpl-mlai-${Date.now().toString(36)}`;
    const created = Math.floor(Date.now() / 1000);
    const encoder = new TextEncoder();

    let sessionId = null;

    const cleanupArtifacts = () => {
      if (sessionId && /^[A-Za-z0-9_-]{1,80}$/.test(sessionId)) {
        try {
          fs.rmSync(path.join(mlaiHome, "sessions", sessionId), { recursive: true, force: true });
        } catch {
        }
      }
    };

    return await new Promise((resolveExecute) => {
      let settled = false;
      let streamStarted = false;
      let streamController = null;
      let finished = false;
      let roleEmitted = false;
      let rpcSeq = 0;
      let initId = null;
      let sessionNewId = null;
      let setModeId = null;
      let setModelId = null;
      let promptId = null;
      let availableModels = [];
      let spawnError = null;
      let stderrText = "";
      const pendingChunks = [];

      const transformedBody = {
        model: requestedModel,
        mode,
        ...(effort ? { effort } : {}),
        cwd: workspaceCwd,
      };

      const enqueueRaw = (str) => {
        const bytes = encoder.encode(str);
        if (streamController) {
          streamController.enqueue(bytes);
        } else {
          pendingChunks.push(bytes);
        }
      };

      const openStreamResponse = () => {
        if (settled) return;
        settled = true;
        streamStarted = true;
        const sseStream = new ReadableStream({
          start(controller) {
            streamController = controller;
            for (const bytes of pendingChunks) {
              controller.enqueue(bytes);
            }
            pendingChunks.length = 0;
            if (finished) {
              controller.close();
            }
          },
        });
        resolveExecute({
          response: new Response(sseStream, {
            status: 200,
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
              Connection: "keep-alive",
            },
          }),
          url: "mlai://acp/stdio",
          headers: {},
          transformedBody,
        });
      };

      const failBeforeStream = (message, rpcCode = null) => {
        if (settled) return;
        settled = true;
        const { status, type } = classifyCliError(message, rpcCode);
        resolveExecute({
          response: new Response(
            JSON.stringify({
              error: {
                message: String(message || "ML.ai ACP request failed"),
                type,
              },
            }),
            {
              status,
              headers: { "Content-Type": "application/json" },
            }
          ),
          url: "mlai://acp/stdio",
          headers: {},
          transformedBody,
        });
      };

      const child = spawn(bin, ["acp"], {
        cwd: workspaceCwd,
        env: childEnv,
        stdio: ["pipe", "pipe", "pipe"],
        shell: process.platform === "win32",
      });

      const emitDelta = (text) => {
        if (finished || !text) return;
        if (!roleEmitted) {
          roleEmitted = true;
          enqueueRaw(makeChunk(completionId, created, requestedModel, { role: "assistant", content: "" }));
        }
        enqueueRaw(makeChunk(completionId, created, requestedModel, { content: text }));
        if (!streamStarted) {
          openStreamResponse();
        }
      };

      const sendRpc = (method, params) => {
        const id = ++rpcSeq;
        if (!finished && child.stdin.writable) {
          child.stdin.write(rpcLine(method, params, id));
        }
        return id;
      };

      const sendPrompt = () => {
        promptId = sendRpc("session/prompt", {
          sessionId,
          prompt: promptParts,
        });
      };

      const terminateChild = () => {
        try {
          child.stdin.end();
        } catch {
        }
        const killTimer = setTimeout(() => {
          if (!child.killed) {
            try {
              child.kill("SIGKILL");
            } catch {
            }
          }
          cleanupArtifacts();
        }, 1500);
        killTimer.unref?.();
      };

      const finish = (errorMessage = null, finishReason = "stop", rpcCode = null) => {
        if (finished) return;
        finished = true;
        clearTimeout(timeoutTimer);
        signal?.removeEventListener("abort", onAbort);

        if (errorMessage && !streamStarted) {
          terminateChild();
          failBeforeStream(errorMessage, rpcCode);
          return;
        }

        if (errorMessage) {
          if (!roleEmitted) {
            roleEmitted = true;
            enqueueRaw(makeChunk(completionId, created, requestedModel, { role: "assistant", content: "" }));
          }
          enqueueRaw(makeChunk(completionId, created, requestedModel, { content: `Error: ${errorMessage}` }));
        } else if (!roleEmitted) {
          roleEmitted = true;
          enqueueRaw(makeChunk(completionId, created, requestedModel, { role: "assistant", content: "" }));
        }

        enqueueRaw(makeChunk(completionId, created, requestedModel, {}, finishReason));
        enqueueRaw("data: [DONE]\n\n");

        if (!streamStarted) {
          openStreamResponse();
        } else if (streamController) {
          streamController.close();
        }

        terminateChild();
      };

      const onAbort = () => {
        if (sessionId && !finished && child.stdin.writable) {
          try {
            child.stdin.write(rpcLine("session/cancel", { sessionId }));
          } catch {
          }
        }
        if (!streamStarted) {
          finish("ML.ai ACP request aborted or timed out", "stop");
        } else {
          finish(null, "stop");
        }
      };

      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });

      const timeoutTimer = setTimeout(() => {
        onAbort();
      }, timeoutMs);
      timeoutTimer.unref?.();

      child.on("error", (err) => {
        spawnError = err;
        log?.error?.("MLAI", `Failed to spawn mlai binary (${bin}): ${err.message}`);
        finish(`Failed to start mlai CLI (${bin}): ${err.message}. Install with: npm install -g mlai-code`);
      });

      let buffer = "";
      child.stdout.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        let nl;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;

          let msg;
          try {
            msg = JSON.parse(line);
          } catch {
            continue;
          }

          if (msg.method === "session/request_permission" && msg.id !== undefined) {
            const chosen = pickPermissionOption(msg.params?.options, mode);
            if (chosen && child.stdin.writable) {
              child.stdin.write(
                JSON.stringify({
                  jsonrpc: "2.0",
                  id: msg.id,
                  result: { outcome: { outcome: "selected", optionId: chosen.optionId } },
                }) + "\n"
              );
            }
            continue;
          }

          if (msg.method === "session/update") {
            const update = msg.params?.update || {};
            if (update.sessionUpdate === "agent_message_chunk") {
              const content = update.content;
              const text = typeof content === "string" ? content : content?.text || "";
              if (text) emitDelta(text);
            }
            continue;
          }

          if (msg.id === initId) {
            if (msg.error) {
              finish(msg.error.message || "ML.ai ACP initialize failed", "stop", msg.error.code);
              return;
            }
            sessionNewId = sendRpc("session/new", {
              cwd: workspaceCwd,
              mcpServers: [],
            });
            continue;
          }

          if (msg.id === sessionNewId) {
            if (msg.error) {
              finish(msg.error.message || "ML.ai ACP session/new failed", "stop", msg.error.code);
              return;
            }
            sessionId = msg.result?.sessionId || null;
            if (!sessionId) {
              finish("ML.ai ACP session/new returned no sessionId");
              return;
            }
            availableModels = Array.isArray(msg.result?.models?.availableModels)
              ? msg.result.models.availableModels
              : [];
            setModeId = sendRpc("session/set_mode", {
              sessionId,
              modeId: mode,
            });
            continue;
          }

          if (msg.id === setModeId) {
            const hasTarget =
              requestedModel &&
              (availableModels.length === 0 ||
                availableModels.some((m) => m?.modelId === requestedModel));
            if (hasTarget) {
              setModelId = sendRpc("session/set_model", {
                sessionId,
                modelId: requestedModel,
              });
            } else {
              sendPrompt();
            }
            continue;
          }

          if (msg.id === setModelId) {
            sendPrompt();
            continue;
          }

          if (msg.id === promptId) {
            if (msg.error) {
              finish(msg.error.message || "ML.ai ACP prompt failed", "stop", msg.error.code);
              return;
            }
            finish(null, "stop");
            return;
          }

          if (msg.error) {
            finish(msg.error.message || `ML.ai ACP error ${msg.error.code}`, "stop", msg.error.code);
            return;
          }
        }
      });

      child.stderr.on("data", (chunk) => {
        const text = chunk.toString("utf8");
        if (stderrText.length < 2000) stderrText += text;
        log?.debug?.("MLAI", `stderr: ${text.slice(0, 200)}`);
      });

      child.on("close", (code) => {
        if (!finished) {
          if (code !== 0 && !spawnError) {
            const detail = stderrText.trim().slice(0, 300);
            finish(roleEmitted ? null : detail || `ML.ai CLI exited with code ${code}`);
          } else {
            finish();
          }
        }
        cleanupArtifacts();
      });

      initId = sendRpc("initialize", {
        protocolVersion: 1,
        clientInfo: { name: "jakyrouter", version: "1.0" },
        clientCapabilities: {},
      });
    });
  }
}

export default MlaiExecutor;
