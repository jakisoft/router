import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { assertPublicUrlResolved } from "@/shared/utils/ssrfGuard";
import { getProviderConnections, getCombos } from "@/lib/localDb";
import { getUsageStats } from "@/lib/usageDb";
import {
  getSessionDir,
  listWorkspaceFiles,
  readWorkspaceFile,
  writeWorkspaceFile,
  deleteWorkspaceFile,
  copyExternalFileToWorkspace,
  sanitizeSessionId,
  isTextFile,
} from "@/lib/agentWorkspace";
import {
  listAgentSkills,
  getAgentSkill,
  installAgentSkill,
  deleteAgentSkill,
} from "@/lib/agentSkills";
import {
  listMemories,
  searchMemories,
  saveMemory,
  deleteMemory,
} from "@/lib/agentMemory";
import { recordAdminAudit } from "@/lib/adminAudit";

const MAX_FETCH_CHARS = 14000;
const MAX_READ_CHARS = 36000;
const MAX_CMD_OUTPUT = 24000;
const TERMINAL_TIMEOUT_MS = 60000;
const TERMINAL_MAX_TIMEOUT_MS = 180000;

const BG_PROCESSES = globalThis.__jaky_agent_bg_processes || (globalThis.__jaky_agent_bg_processes = new Map());

const BLOCKED_CMD_PATTERNS = [
  /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+\/(\s|$|\*)/i,
  /\brm\s+-[a-z]*f[a-z]*r[a-z]*\s+\/(\s|$|\*)/i,
  /\bmkfs(\.[a-z0-9]+)?\b/i,
  /\bdd\s+[^|;]*\bof=\/dev\/(sd|vd|nvme|hd|xvd)/i,
  /:\(\)\s*\{\s*:\|:\s*&\s*\}\s*;\s*:/,
  /\b(shutdown|reboot|poweroff|halt|init\s+[06])\b/i,
];

const SENSITIVE_ENV_KEY = /(SECRET|PASSWORD|PASSWD|API_KEY|TOKEN|PRIVATE_KEY|CREDENTIALS)/i;

function stripHtmlToText(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(br|p|div|li|tr|h[1-6]|section|article)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function buildSafeExecEnv(workspaceDir) {
  const safeEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (SENSITIVE_ENV_KEY.test(k)) continue;
    safeEnv[k] = v;
  }
  safeEnv.WORKSPACE_DIR = workspaceDir;
  safeEnv.TERM = "dumb";
  safeEnv.CI = "1";
  return safeEnv;
}

function assertSafeCommand(command) {
  const cmd = String(command || "").trim();
  if (!cmd) throw new Error("Missing command parameter");
  for (const pat of BLOCKED_CMD_PATTERNS) {
    if (pat.test(cmd)) {
      throw new Error("Blocked destructive system command for VPS safety");
    }
  }
  return cmd;
}

function resolveExecCwd(sessionId, requestedCwd) {
  const { dir } = getSessionDir(sessionId);
  const raw = String(requestedCwd || "").trim();
  if (!raw || raw === "workspace") return dir;
  const resolved = path.resolve(raw);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Directory not found: ${resolved}`);
  }
  return resolved;
}

function execInWorkspace(sessionId, command, timeoutMs = TERMINAL_TIMEOUT_MS, requestedCwd = "") {
  const safeCmd = assertSafeCommand(command);
  const { dir: workspaceDir } = getSessionDir(sessionId);
  const cwd = resolveExecCwd(sessionId, requestedCwd);
  const started = Date.now();
  return new Promise((resolve) => {
    execFile(
      "/bin/bash",
      ["-lc", safeCmd],
      {
        cwd,
        timeout: Math.min(TERMINAL_MAX_TIMEOUT_MS, Math.max(2000, Number(timeoutMs) || TERMINAL_TIMEOUT_MS)),
        maxBuffer: 4 * 1024 * 1024,
        env: buildSafeExecEnv(workspaceDir),
      },
      (error, stdout, stderr) => {
        const out = String(stdout || "");
        const err = String(stderr || "");
        const exitCode = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        resolve({
          command: safeCmd,
          cwd,
          exitCode,
          timedOut: Boolean(error?.killed),
          durationMs: Date.now() - started,
          stdout: out.length > MAX_CMD_OUTPUT ? `${out.slice(0, MAX_CMD_OUTPUT)}\n[Output truncated]` : out,
          stderr: err.length > MAX_CMD_OUTPUT ? `${err.slice(0, MAX_CMD_OUTPUT)}\n[Stderr truncated]` : err,
        });
      }
    );
  });
}

function spawnBackgroundProcess(sessionId, command, requestedCwd = "") {
  const safeCmd = assertSafeCommand(command);
  const { safeId, dir: workspaceDir } = getSessionDir(sessionId);
  const cwd = resolveExecCwd(sessionId, requestedCwd);
  const processId = `bg_${crypto.randomUUID().slice(0, 8)}`;
  const logsDir = path.join(workspaceDir, "logs");
  fs.mkdirSync(logsDir, { recursive: true });
  const logRelPath = `logs/${processId}.log`;
  const logFullPath = path.join(workspaceDir, logRelPath);
  const outFd = fs.openSync(logFullPath, "a");

  const child = spawn("/bin/bash", ["-lc", safeCmd], {
    cwd,
    env: buildSafeExecEnv(workspaceDir),
    detached: true,
    stdio: ["ignore", outFd, outFd],
  });

  const record = {
    processId,
    sessionId: safeId,
    pid: child.pid,
    command: safeCmd,
    cwd,
    logPath: logRelPath,
    logFullPath,
    status: "running",
    exitCode: null,
    signal: null,
    startedAt: Date.now(),
    finishedAt: null,
  };

  BG_PROCESSES.set(processId, record);

  child.on("exit", (code, signal) => {
    record.status = code === 0 ? "done" : "failed";
    record.exitCode = typeof code === "number" ? code : null;
    record.signal = signal || null;
    record.finishedAt = Date.now();
    try { fs.closeSync(outFd); } catch {}
  });

  child.on("error", (err) => {
    record.status = "failed";
    record.exitCode = 1;
    record.finishedAt = Date.now();
    try { fs.appendFileSync(logFullPath, `\n[spawn error] ${err?.message || err}\n`); } catch {}
    try { fs.closeSync(outFd); } catch {}
  });

  child.unref();

  return {
    started: true,
    background: true,
    processId,
    pid: child.pid,
    cwd,
    logPath: logRelPath,
    note: "Background process started. Call process_status with this processId to monitor output and completion.",
  };
}

function readTailLines(filePath, maxLines = 80, maxChars = 12000) {
  if (!fs.existsSync(filePath)) return "";
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const lines = raw.split(/\r?\n/);
    const tail = lines.slice(-Math.min(300, Math.max(10, maxLines))).join("\n");
    return tail.length > maxChars ? tail.slice(-maxChars) : tail;
  } catch {
    return "";
  }
}

function runProcessStatus(sessionId, args) {
  const safeId = sanitizeSessionId(sessionId);
  const processId = String(args?.processId || "").trim();
  const tailLines = Number(args?.tailLines || 80);

  if (!processId) {
    const list = [];
    for (const rec of BG_PROCESSES.values()) {
      if (rec.sessionId !== safeId) continue;
      list.push({
        processId: rec.processId,
        pid: rec.pid,
        command: rec.command.slice(0, 120),
        cwd: rec.cwd,
        status: rec.status,
        exitCode: rec.exitCode,
        logPath: rec.logPath,
        elapsedSec: Number((((rec.finishedAt || Date.now()) - rec.startedAt) / 1000).toFixed(1)),
      });
    }
    return { count: list.length, processes: list };
  }

  const rec = BG_PROCESSES.get(processId);
  if (!rec || rec.sessionId !== safeId) {
    return { error: `Background process not found: ${processId}` };
  }

  let alive = rec.status === "running";
  if (alive && rec.pid) {
    try {
      process.kill(rec.pid, 0);
    } catch {
      alive = false;
      if (rec.status === "running") {
        rec.status = "done";
        rec.finishedAt = Date.now();
      }
    }
  }

  return {
    processId: rec.processId,
    pid: rec.pid,
    command: rec.command,
    cwd: rec.cwd,
    status: rec.status,
    alive,
    exitCode: rec.exitCode,
    signal: rec.signal,
    logPath: rec.logPath,
    elapsedSec: Number((((rec.finishedAt || Date.now()) - rec.startedAt) / 1000).toFixed(1)),
    outputTail: readTailLines(rec.logFullPath, tailLines),
  };
}

function runStopProcess(sessionId, args) {
  const safeId = sanitizeSessionId(sessionId);
  const processId = String(args?.processId || "").trim();
  if (!processId) return { error: "Missing processId parameter" };
  const rec = BG_PROCESSES.get(processId);
  if (!rec || rec.sessionId !== safeId) {
    return { error: `Background process not found: ${processId}` };
  }
  if (rec.pid && rec.status === "running") {
    try { process.kill(-rec.pid, "SIGTERM"); } catch {
      try { process.kill(rec.pid, "SIGTERM"); } catch {}
    }
    setTimeout(() => {
      if (rec.status === "running" && rec.pid) {
        try { process.kill(-rec.pid, "SIGKILL"); } catch {
          try { process.kill(rec.pid, "SIGKILL"); } catch {}
        }
      }
    }, 3000);
  }
  rec.status = "stopped";
  rec.finishedAt = Date.now();
  return { stopped: true, processId: rec.processId, pid: rec.pid };
}

async function runTerminal(sessionId, args) {
  const command = String(args?.command || "").trim();
  if (!command) return { error: "Missing command parameter" };
  if (args?.background) {
    return spawnBackgroundProcess(sessionId, command, args?.cwd);
  }
  return await execInWorkspace(sessionId, command, args?.timeoutMs, args?.cwd);
}

async function runVpsInfo(sessionId) {
  const memTotal = os.totalmem();
  const memFree = os.freemem();
  const disk = await execInWorkspace(sessionId, "df -h / | tail -n 1", 5000, "/").catch(() => null);
  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()} (${os.arch()})`,
    cpus: os.cpus()?.length || 0,
    loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
    uptimeHours: Number((os.uptime() / 3600).toFixed(2)),
    memoryUsedMb: Math.round((memTotal - memFree) / (1024 * 1024)),
    memoryTotalMb: Math.round(memTotal / (1024 * 1024)),
    rootDisk: disk?.stdout?.trim() || null,
  };
}

async function runInstallPackage(sessionId, args) {
  const manager = String(args?.manager || "npm").toLowerCase();
  const pkgs = (Array.isArray(args?.packages) ? args.packages : String(args?.packages || "").split(/\s+/))
    .map((p) => String(p).trim())
    .filter((p) => /^[a-zA-Z0-9@._/\-=<>~^]+$/.test(p));
  if (pkgs.length === 0) return { error: "Provide one or more valid package names" };

  const { dir } = getSessionDir(sessionId);
  let cmd;
  if (manager === "pip" || manager === "python") {
    cmd = `python3 -m pip install --target ./.pylibs ${pkgs.join(" ")}`;
  } else {
    if (!fs.existsSync(path.join(dir, "package.json"))) {
      fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "agent-workspace", private: true, type: "module" }, null, 2));
    }
    cmd = `npm install --no-audit --no-fund ${pkgs.join(" ")}`;
  }
  return await execInWorkspace(sessionId, cmd, 120000);
}

async function runTests(sessionId, args) {
  const { dir } = getSessionDir(sessionId);
  let cmd = String(args?.command || "").trim();
  const targetFile = String(args?.file || "").trim();

  if (!cmd) {
    if (targetFile) {
      if (targetFile.endsWith(".py")) cmd = `python3 -m unittest "${targetFile}"`;
      else if (targetFile.endsWith(".js") || targetFile.endsWith(".mjs")) cmd = `node --test "${targetFile}"`;
      else cmd = `node "${targetFile}"`;
    } else if (fs.existsSync(path.join(dir, "package.json"))) {
      cmd = "npm test";
    } else {
      const files = fs.readdirSync(dir);
      const jsTest = files.find((f) => /\.test\.(js|mjs|cjs)$/.test(f));
      const pyTest = files.find((f) => /^test_.*\.py$|_test\.py$/.test(f));
      if (jsTest) cmd = "node --test";
      else if (pyTest) cmd = "python3 -m unittest discover -v";
      else return { error: "No test files or package.json found in workspace." };
    }
  }

  const res = await execInWorkspace(sessionId, cmd, args?.timeoutMs || 60000);
  return { passed: res.exitCode === 0 && !res.timedOut, ...res };
}

function runFindFiles(sessionId, args) {
  const pattern = String(args?.pattern || "").trim().toLowerCase();
  const all = listWorkspaceFiles(sessionId);
  const matched = pattern
    ? all.filter((f) => f.path.toLowerCase().includes(pattern) || f.name.toLowerCase().includes(pattern))
    : all;
  return { count: matched.length, files: matched };
}

function runGrepSearch(sessionId, args) {
  const query = String(args?.query || "").trim();
  if (!query) return { error: "Missing query parameter" };
  const isRegex = Boolean(args?.isRegex);
  const caseSensitive = Boolean(args?.caseSensitive);
  let matcher;
  try {
    matcher = isRegex
      ? new RegExp(query, caseSensitive ? "g" : "gi")
      : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), caseSensitive ? "g" : "gi");
  } catch (err) {
    return { error: `Invalid regex: ${err.message}` };
  }

  const files = listWorkspaceFiles(sessionId).filter((f) => isTextFile(f.name));
  const matches = [];
  for (const file of files) {
    if (matches.length >= 60) break;
    try {
      const entry = readWorkspaceFile(sessionId, file.path);
      const lines = (entry.text || "").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (matches.length >= 60) return;
        matcher.lastIndex = 0;
        if (matcher.test(line)) {
          matches.push({ path: file.path, line: idx + 1, text: line.trim().slice(0, 240) });
        }
      });
    } catch {}
  }
  return { query, count: matches.length, matches };
}

function runPatchFile(sessionId, args) {
  const filePath = String(args?.path || "").trim();
  const target = String(args?.target ?? "");
  const replacement = String(args?.replacement ?? "");
  const replaceAll = Boolean(args?.replaceAll);
  if (!filePath || !target) return { error: "path and target are required" };
  const entry = readWorkspaceFile(sessionId, filePath);
  if (entry.text === null) return { error: "Cannot patch binary file" };
  if (!entry.text.includes(target)) return { error: `Target snippet not found in ${filePath}` };
  const updated = replaceAll ? entry.text.split(target).join(replacement) : entry.text.replace(target, replacement);
  const saved = writeWorkspaceFile(sessionId, filePath, updated);
  return { patched: true, file: saved };
}

function runUpdatePlan(args) {
  const rawSteps = Array.isArray(args?.steps) ? args.steps : [];
  const validStatuses = new Set(["pending", "in_progress", "done", "skipped", "failed"]);
  const steps = rawSteps.slice(0, 20).map((s, idx) => ({
    id: `step_${idx}`,
    title: String(s?.title || s || "").trim(),
    status: validStatuses.has(s?.status) ? s.status : "pending",
    note: s?.note ? String(s.note).trim().slice(0, 180) : "",
  })).filter((s) => s.title);
  return { updated: true, plan: steps };
}

function runPreviewWeb(sessionId, args) {
  const rawPath = String(args?.path || "preview.html").trim();
  const filePath = /\.(html|htm|svg)$/i.test(rawPath) ? rawPath : `${rawPath}.html`;
  const html = args?.html !== undefined ? String(args.html) : null;
  const title = String(args?.title || filePath).trim();

  let saved;
  let previewText = "";
  if (html !== null) {
    saved = writeWorkspaceFile(sessionId, filePath, html);
    previewText = html;
  } else {
    const existing = readWorkspaceFile(sessionId, filePath);
    saved = {
      name: existing.name,
      path: existing.path,
      ext: existing.ext,
      size: existing.size,
      kind: existing.kind,
      mimeType: existing.mimeType,
      url: existing.url,
      downloadUrl: existing.downloadUrl,
    };
    previewText = existing.text || "";
  }

  return {
    previewReady: true,
    file: saved,
    deliverArtifact: { ...saved, livePreview: true, title, previewText: previewText.slice(0, 120000) },
  };
}

function buildToneWavBuffer(frequency = 440, durationSec = 1.5, sampleRate = 22050) {
  const numSamples = Math.floor(sampleRate * Math.min(10, Math.max(0.2, durationSec)));
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, i / 500) * Math.min(1, (numSamples - i) / 800);
    const val = Math.sin(2 * Math.PI * frequency * t) * 0.35 * env;
    buf.writeInt16LE(Math.round(val * 32767), 44 + i * 2);
  }
  return buf;
}

async function runGenerateAudio(sessionId, args) {
  const rawName = String(args?.filename || `audio_${Date.now()}.wav`).trim();
  const text = String(args?.text || "").trim();
  const model = String(args?.model || "").trim();
  const voice = String(args?.voice || "alloy").trim();

  if (text && model) {
    try {
      const port = process.env.PORT || 20127;
      const ttsRes = await fetch(`http://127.0.0.1:${port}/api/v1/audio/speech`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, input: text, voice }),
      });
      if (ttsRes.ok) {
        const arrBuf = await ttsRes.arrayBuffer();
        const fileName = /\.(mp3|wav|ogg|opus)$/i.test(rawName) ? rawName : `${rawName.replace(/\.[^.]+$/, "")}.mp3`;
        const saved = writeWorkspaceFile(sessionId, fileName, Buffer.from(arrBuf));
        return { generated: true, source: "tts", file: saved, deliverArtifact: saved };
      }
    } catch {}
  }

  const freq = Number(args?.frequency || 523.25);
  const dur = Number(args?.duration || 1.5);
  const fileName = rawName.toLowerCase().endsWith(".wav") ? rawName : `${rawName.replace(/\.[^.]+$/, "")}.wav`;
  const wav = buildToneWavBuffer(freq, dur);
  const saved = writeWorkspaceFile(sessionId, fileName, wav);
  return { generated: true, source: "synth_wav", file: saved, deliverArtifact: saved };
}

async function runGenerateImage(sessionId, args) {
  const prompt = String(args?.prompt || "").trim();
  const model = String(args?.model || "").trim();
  const size = String(args?.size || "1024x1024").trim();
  const rawName = String(args?.filename || `image_${Date.now()}.png`).trim();
  const fileName = /\.(png|jpg|jpeg|webp)$/i.test(rawName) ? rawName : `${rawName.replace(/\.[^.]+$/, "")}.png`;
  if (!prompt || !model) return { error: "Provide prompt and a connected image generation model ID." };

  const port = process.env.PORT || 20127;
  const res = await fetch(`http://127.0.0.1:${port}/api/v1/images/generations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt, size, response_format: "b64_json" }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: data?.error?.message || data?.error || `Image generation failed (${res.status})` };
  const item = data?.data?.[0];
  let buf = null;
  if (item?.b64_json) buf = Buffer.from(item.b64_json, "base64");
  else if (item?.url) {
    await assertPublicUrlResolved(item.url);
    const imgRes = await fetch(item.url);
    if (imgRes.ok) buf = Buffer.from(await imgRes.arrayBuffer());
  }
  if (!buf) return { error: "Provider did not return image bytes" };
  const saved = writeWorkspaceFile(sessionId, fileName, buf);
  return { generated: true, file: saved, deliverArtifact: saved };
}

async function runGenerateVideo(sessionId, args) {
  const rawName = String(args?.filename || `clip_${Date.now()}.mp4`).trim();
  const fileName = /\.(mp4|webm)$/i.test(rawName) ? rawName : `${rawName.replace(/\.[^.]+$/, "")}.mp4`;
  const duration = Math.min(15, Math.max(1, Number(args?.duration || 4)));
  const color = /^[a-zA-Z0-9#]+$/.test(String(args?.background || "")) ? String(args.background) : "#111827";
  const text = String(args?.text || "JakyRouter Agent").replace(/[:'\\"]/g, " ").slice(0, 80);

  const cmd = `ffmpeg -y -f lavfi -i "color=c=${color}:s=854x480:d=${duration}:r=24" -f lavfi -i "sine=frequency=440:duration=${duration}" -vf "drawtext=text='${text}':fontcolor=white:fontsize=36:x=(w-text_w)/2:y=(h-text_h)/2" -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest "${fileName}" 2>&1 || ffmpeg -y -f lavfi -i "testsrc2=size=640x360:rate=24:duration=${duration}" -c:v libx264 -pix_fmt yuv420p "${fileName}" 2>&1`;
  const execRes = await execInWorkspace(sessionId, cmd, 60000);
  if (execRes.exitCode !== 0) {
    return { error: "ffmpeg is not installed or failed to render video", details: execRes.stdout || execRes.stderr };
  }
  const entry = readWorkspaceFile(sessionId, fileName);
  const saved = {
    name: entry.name,
    path: entry.path,
    ext: entry.ext,
    size: entry.size,
    kind: entry.kind,
    mimeType: entry.mimeType,
    url: entry.url,
    downloadUrl: entry.downloadUrl,
  };
  return { generated: true, file: saved, deliverArtifact: saved };
}

async function runHttpRequest(args) {
  const url = String(args?.url || "").trim();
  const method = String(args?.method || "GET").toUpperCase();
  if (!url) return { error: "Missing url parameter" };
  if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(method)) {
    return { error: `Unsupported HTTP method: ${method}` };
  }
  await assertPublicUrlResolved(url);

  const headers = { "User-Agent": "JakyRouterAgent/1.0", ...(args?.headers && typeof args.headers === "object" ? args.headers : {}) };
  let body;
  if (args?.body !== undefined && method !== "GET" && method !== "HEAD") {
    body = typeof args.body === "string" ? args.body : JSON.stringify(args.body);
    if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) {
      headers["Content-Type"] = "application/json";
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  const started = Date.now();
  try {
    const res = await fetch(url, { method, headers, body, signal: controller.signal });
    const raw = await res.text();
    const contentType = res.headers.get("content-type") || "";
    const truncated = raw.length > MAX_FETCH_CHARS;
    return {
      url: res.url || url,
      method,
      status: res.status,
      ok: res.ok,
      durationMs: Date.now() - started,
      contentType,
      truncated,
      body: truncated ? `${raw.slice(0, MAX_FETCH_CHARS)}...` : raw,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function runWebFetch(args) {
  const url = String(args?.url || "").trim();
  if (!url) return { error: "Missing url parameter" };
  let parsed;
  try { parsed = new URL(url); } catch { return { error: "Invalid URL format" }; }
  if (!["http:", "https:"].includes(parsed.protocol)) return { error: "Only http and https URLs are supported" };
  await assertPublicUrlResolved(url);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; JakyRouterAgent/1.0)", Accept: "text/html,application/json,text/plain,*/*" },
    });
    const contentType = res.headers.get("content-type") || "";
    const raw = await res.text();
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
    const title = titleMatch ? stripHtmlToText(titleMatch[1]).slice(0, 120) : parsed.hostname;
    const text = contentType.includes("html") ? stripHtmlToText(raw) : raw.trim();
    const truncated = text.length > MAX_FETCH_CHARS;
    return {
      url: res.url || url,
      title,
      status: res.status,
      contentType,
      truncated,
      content: truncated ? `${text.slice(0, MAX_FETCH_CHARS)}...` : text,
      sources: [{ title, url: res.url || url, snippet: text.slice(0, 180) }],
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function runWebSearch(args) {
  const query = String(args?.query || "").trim();
  const limit = Math.min(8, Math.max(1, Number(args?.max_results || 5)));
  if (!query) return { error: "Missing query parameter" };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(ddgUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html",
      },
    });
    const html = await res.text();
    const results = [];
    const blockRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/div>)?/gi;
    let m;
    while ((m = blockRegex.exec(html)) !== null && results.length < limit) {
      let href = m[1] || "";
      if (href.includes("uddg=")) {
        try {
          const u = new URL(href.startsWith("http") ? href : `https:${href}`);
          href = decodeURIComponent(u.searchParams.get("uddg") || href);
        } catch {}
      }
      const title = stripHtmlToText(m[2]);
      const snippet = stripHtmlToText(m[3] || m[4] || "");
      if (title && href) results.push({ title, url: href, snippet });
    }
    return { query, count: results.length, results, sources: results };
  } finally {
    clearTimeout(timeout);
  }
}

async function runRouterStatus() {
  const [connections, combos, stats] = await Promise.all([
    getProviderConnections().catch(() => []),
    getCombos().catch(() => []),
    getUsageStats().catch(() => null),
  ]);
  const activeConns = connections.filter((c) => c.isActive !== false);
  const byProvider = {};
  for (const c of activeConns) {
    const key = c.provider || "unknown";
    byProvider[key] = (byProvider[key] || 0) + 1;
  }
  return {
    activeConnections: activeConns.length,
    totalConnections: connections.length,
    providers: Object.entries(byProvider).map(([provider, count]) => ({ provider, connections: count })),
    combos: combos.map((cb) => ({ name: cb.name, models: (cb.models || []).length })),
    usageToday: stats ? {
      requests: stats.totalRequests || 0,
      inputTokens: stats.totalPromptTokens || 0,
      outputTokens: stats.totalCompletionTokens || 0,
      costUsd: stats.totalCost || 0,
    } : null,
  };
}

function runCalculator(args) {
  const expr = String(args?.expression || "").trim();
  if (!expr) return { error: "Missing expression parameter" };
  if (expr.length > 240) return { error: "Expression too long" };
  const cleaned = expr.replace(/\^/g, "**");
  if (!/^[0-9+\-*/%().\s,eE]+$/.test(cleaned.replace(/\b(Math\.(sqrt|abs|round|floor|ceil|pow|min|max|log|log10|sin|cos|tan|PI|E))\b/g, ""))) {
    return { error: "Unsupported characters in math expression" };
  }
  try {
    const fn = new Function(`"use strict"; return (${cleaned});`);
    const result = fn();
    if (typeof result !== "number" || !Number.isFinite(result)) return { error: "Expression did not evaluate to a finite number" };
    return { expression: expr, result };
  } catch (err) {
    return { error: err?.message || "Invalid expression" };
  }
}

function runCurrentTime() {
  const now = new Date();
  return { iso: now.toISOString(), utc: now.toUTCString(), unixSeconds: Math.floor(now.getTime() / 1000) };
}

function runReadFile(sessionId, args) {
  const filePath = String(args?.path || "").trim();
  if (!filePath) return { error: "Missing path parameter" };
  const entry = readWorkspaceFile(sessionId, filePath);
  if (entry.text === null) {
    return { path: entry.path, size: entry.size, kind: entry.kind, mimeType: entry.mimeType, note: "Binary media file; use send_file to deliver in chat." };
  }
  const startLine = Number(args?.startLine || 0);
  const endLine = Number(args?.endLine || 0);
  if (startLine > 0 || endLine > 0) {
    const lines = entry.text.split(/\r?\n/);
    const from = Math.max(1, startLine || 1);
    const to = Math.min(lines.length, endLine || lines.length);
    const sliced = lines.slice(from - 1, to).map((l, idx) => `${from + idx}: ${l}`).join("\n");
    const truncated = sliced.length > MAX_READ_CHARS;
    return {
      path: entry.path,
      size: entry.size,
      totalLines: lines.length,
      range: [from, to],
      truncated,
      content: truncated ? `${sliced.slice(0, MAX_READ_CHARS)}\n[Truncated]` : sliced,
    };
  }
  const truncated = entry.text.length > MAX_READ_CHARS;
  return { path: entry.path, size: entry.size, truncated, content: truncated ? `${entry.text.slice(0, MAX_READ_CHARS)}\n[Truncated]` : entry.text };
}

function runWriteFile(sessionId, args) {
  const filePath = String(args?.path || "").trim();
  const content = String(args?.content ?? "");
  const deliver = args?.deliver !== false;
  if (!filePath) return { error: "Missing path parameter" };
  const saved = writeWorkspaceFile(sessionId, filePath, content);
  return { saved: true, file: saved, deliverArtifact: deliver ? { ...saved, previewText: content.slice(0, 120000) } : null };
}

function runSendFile(sessionId, args) {
  const rawPath = String(args?.path || "").trim();
  const caption = String(args?.caption || "").trim();
  const title = String(args?.title || "").trim();
  if (!rawPath) return { error: "Missing path parameter" };

  const { dir: workspaceDir } = getSessionDir(sessionId);
  let entry;
  if (path.isAbsolute(rawPath)) {
    const resolved = path.resolve(rawPath);
    if (resolved.startsWith(`${workspaceDir}${path.sep}`)) {
      const rel = path.relative(workspaceDir, resolved);
      entry = readWorkspaceFile(sessionId, rel);
    } else {
      const copied = copyExternalFileToWorkspace(sessionId, resolved);
      entry = readWorkspaceFile(sessionId, copied.path);
    }
  } else {
    entry = readWorkspaceFile(sessionId, rawPath);
  }

  const isWebPreview = Boolean(args?.livePreview) && (entry.ext === "html" || entry.ext === "htm" || entry.ext === "svg");
  const artifact = {
    name: entry.name,
    title: title || entry.name,
    path: entry.path,
    ext: entry.ext,
    size: entry.size,
    kind: entry.kind,
    mimeType: entry.mimeType,
    url: entry.url,
    downloadUrl: entry.downloadUrl,
    livePreview: isWebPreview,
    caption: caption || null,
    previewText: entry.text ? entry.text.slice(0, 120000) : null,
  };
  return {
    delivered: true,
    file: { name: entry.name, path: entry.path, kind: entry.kind, size: entry.size, url: entry.url },
    deliverArtifact: artifact,
  };
}

function runGenerateSvg(sessionId, args) {
  const rawName = String(args?.filename || `graphic_${Date.now()}.svg`).trim();
  const filePath = rawName.toLowerCase().endsWith(".svg") ? rawName : `${rawName}.svg`;
  const svgCode = String(args?.svg || "").trim();
  const caption = String(args?.caption || "").trim();
  if (!svgCode || !svgCode.includes("<svg")) return { error: "Valid <svg>...</svg> markup is required" };
  const safeSvg = svgCode.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son[a-z]+\s*=\s*["'][^"']*["']/gi, "");
  const saved = writeWorkspaceFile(sessionId, filePath, safeSvg);
  return { created: true, file: saved, deliverArtifact: { ...saved, caption: caption || null, previewText: safeSvg } };
}

function runTransformData(args) {
  const format = String(args?.format || "json").toLowerCase();
  const raw = String(args?.data || "").trim();
  if (!raw) return { error: "Missing data parameter" };
  if (format === "csv") {
    const lines = raw.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length === 0) return { rows: [], count: 0 };
    const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
    const rows = lines.slice(1).map((line) => {
      const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const obj = {};
      headers.forEach((h, i) => { obj[h || `col_${i}`] = cols[i] ?? ""; });
      return obj;
    });
    return { headers, count: rows.length, sample: rows.slice(0, 50) };
  }
  try {
    const parsed = JSON.parse(raw);
    const isArr = Array.isArray(parsed);
    return {
      type: isArr ? "array" : typeof parsed,
      length: isArr ? parsed.length : Object.keys(parsed || {}).length,
      keys: isArr ? (parsed[0] && typeof parsed[0] === "object" ? Object.keys(parsed[0]) : []) : Object.keys(parsed || {}),
      preview: isArr ? parsed.slice(0, 25) : parsed,
    };
  } catch (err) {
    return { error: `Invalid JSON: ${err.message}` };
  }
}

export async function executeAgentTool({ name, arguments: args = {}, sessionId = "default", ip = "" }) {
  const cleanName = String(name || "").trim();
  const safeSession = sanitizeSessionId(sessionId);
  const safeArgs = args && typeof args === "object" ? args : {};

  let result;
  if (cleanName === "update_plan") result = runUpdatePlan(safeArgs);
  else if (cleanName === "vps_info") result = await runVpsInfo(safeSession);
  else if (cleanName === "save_memory") result = { saved: true, memory: saveMemory(safeArgs) };
  else if (cleanName === "search_memory") result = { memories: safeArgs?.query ? searchMemories(safeArgs.query) : listMemories().slice(0, 25) };
  else if (cleanName === "delete_memory") result = deleteMemory(safeArgs?.id || safeArgs?.key || "");
  else if (cleanName === "run_terminal") result = await runTerminal(safeSession, safeArgs);
  else if (cleanName === "process_status") result = runProcessStatus(safeSession, safeArgs);
  else if (cleanName === "stop_process") result = runStopProcess(safeSession, safeArgs);
  else if (cleanName === "install_package") result = await runInstallPackage(safeSession, safeArgs);
  else if (cleanName === "run_tests") result = await runTests(safeSession, safeArgs);
  else if (cleanName === "preview_web") result = runPreviewWeb(safeSession, safeArgs);
  else if (cleanName === "generate_audio") result = await runGenerateAudio(safeSession, safeArgs);
  else if (cleanName === "generate_image") result = await runGenerateImage(safeSession, safeArgs);
  else if (cleanName === "generate_video") result = await runGenerateVideo(safeSession, safeArgs);
  else if (cleanName === "http_request") result = await runHttpRequest(safeArgs);
  else if (cleanName === "web_search") result = await runWebSearch(safeArgs);
  else if (cleanName === "web_fetch") result = await runWebFetch(safeArgs);
  else if (cleanName === "router_status") result = await runRouterStatus();
  else if (cleanName === "calculator") result = runCalculator(safeArgs);
  else if (cleanName === "current_time") result = runCurrentTime();
  else if (cleanName === "list_files") result = { count: listWorkspaceFiles(safeSession).length, files: listWorkspaceFiles(safeSession) };
  else if (cleanName === "find_files") result = runFindFiles(safeSession, safeArgs);
  else if (cleanName === "grep_search") result = runGrepSearch(safeSession, safeArgs);
  else if (cleanName === "read_file") result = runReadFile(safeSession, safeArgs);
  else if (cleanName === "write_file") result = runWriteFile(safeSession, safeArgs);
  else if (cleanName === "patch_file") result = runPatchFile(safeSession, safeArgs);
  else if (cleanName === "delete_file") result = deleteWorkspaceFile(safeSession, safeArgs?.path || "");
  else if (cleanName === "send_file") result = runSendFile(safeSession, safeArgs);
  else if (cleanName === "generate_svg") result = runGenerateSvg(safeSession, safeArgs);
  else if (cleanName === "transform_data") result = runTransformData(safeArgs);
  else if (cleanName === "list_skills") result = { skills: listAgentSkills() };
  else if (cleanName === "read_skill") result = { skill: getAgentSkill(safeArgs?.slug || "") };
  else if (cleanName === "install_skill") result = { installed: true, skill: await installAgentSkill(safeArgs) };
  else if (cleanName === "delete_skill") result = deleteAgentSkill(safeArgs?.slug || "");
  else throw new Error(`Unknown tool: ${cleanName}`);

  const artifact = result?.deliverArtifact || null;
  const plan = result?.plan || null;
  const sources = Array.isArray(result?.sources) ? result.sources : null;
  if (result && ("deliverArtifact" in result || "sources" in result)) {
    const { deliverArtifact, sources: _src, ...rest } = result;
    result = rest;
  }

  if (["run_terminal", "install_package", "install_skill", "delete_skill", "delete_file", "stop_process"].includes(cleanName)) {
    const detailText = cleanName === "run_terminal"
      ? `[${safeArgs?.cwd || "workspace"}${safeArgs?.background ? ":bg" : ""}] ${String(safeArgs?.command || "").slice(0, 200)}`
      : JSON.stringify(safeArgs || {}).slice(0, 200);
    recordAdminAudit({
      category: "agent",
      action: cleanName,
      detail: detailText,
      ip,
      status: result?.error ? "error" : "ok",
    });
  }

  return { ok: !result?.error, name: cleanName, result, artifact, plan, sources };
}
