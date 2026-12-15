import { execFile, execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { assertPublicUrlResolved } from "@/shared/utils/ssrfGuard";
import { getProviderConnections, getCombos } from "@/lib/localDb";
import { getUsageStats } from "@/lib/usageDb";
import {
  getSessionDir,
  listWorkspaceEntries,
  listWorkspaceFiles,
  createWorkspaceFolder,
  readWorkspaceFile,
  writeWorkspaceFile,
  copyOrMoveWorkspacePath,
  deleteWorkspaceFile,
  copyExternalFileToWorkspace,
  buildWorkspaceZipBuffer,
  unarchiveWorkspaceFile,
  sanitizeSessionId,
  isTextFile,
} from "@/lib/agentWorkspace";
import {
  listAgentSkills,
  getAgentSkill,
  installAgentSkill,
  patchAgentSkill,
} from "@/lib/agentSkills";
import {
  listMemories,
  searchMemories,
  saveMemory,
} from "@/lib/agentMemory";
import { recordAdminAudit } from "@/lib/adminAudit";

const MAX_FETCH_CHARS = 14000;
const MAX_READ_CHARS = 36000;
const MAX_CMD_OUTPUT = 24000;
const TERMINAL_TIMEOUT_MS = 60000;
const TERMINAL_MAX_TIMEOUT_MS = 180000;

const BG_PROCESSES = globalThis.__jaky_agent_bg_processes || (globalThis.__jaky_agent_bg_processes = new Map());
const SESSION_PORTS_CACHE = globalThis.__jaky_session_ports_cache || (globalThis.__jaky_session_ports_cache = new Map());
const LISTEN_SNAPSHOT_CACHE = globalThis.__jaky_listen_snapshot_cache || (globalThis.__jaky_listen_snapshot_cache = { ts: 0, entries: [] });
const PORTS_CACHE_TTL_MS = 2500;

function invalidateSessionPortsCache(sessionId) {
  LISTEN_SNAPSHOT_CACHE.ts = 0;
  if (sessionId) {
    SESSION_PORTS_CACHE.delete(sanitizeSessionId(sessionId));
  } else {
    SESSION_PORTS_CACHE.clear();
  }
}

function getListeningSocketsSnapshot() {
  const now = Date.now();
  if (now - LISTEN_SNAPSHOT_CACHE.ts < PORTS_CACHE_TTL_MS && Array.isArray(LISTEN_SNAPSHOT_CACHE.entries)) {
    return LISTEN_SNAPSHOT_CACHE.entries;
  }
  const entries = [];
  try {
    const ssOut = execFileSync("ss", ["-tlnp"], { encoding: "utf8", timeout: 1200 });
    for (const line of ssOut.split(/\r?\n/)) {
      const pm = /(?:\*|0\.0\.0\.0|127\.0\.0\.1|\[::\]|\[::1\]):(\d{4,5})\s/.exec(line);
      if (!pm) continue;
      const port = Number.parseInt(pm[1], 10);
      if (port < 1024 || port > 65535 || SELF_RESERVED_PORTS.has(port)) continue;
      const pids = [];
      for (const m of line.matchAll(/pid=(\d+)/g)) {
        const pid = Number.parseInt(m[1], 10);
        if (Number.isInteger(pid) && pid > 0) pids.push(pid);
      }
      if (pids.length > 0) entries.push({ port, pids });
    }
  } catch {}
  LISTEN_SNAPSHOT_CACHE.ts = now;
  LISTEN_SNAPSHOT_CACHE.entries = entries;
  return entries;
}

function getProcessCwdSafe(pid) {
  try {
    return fs.readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    return "";
  }
}

function getProcessCmdlineSafe(pid) {
  try {
    return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").replace(/\0+/g, " ").trim().slice(0, 160);
  } catch {
    return "";
  }
}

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

function decodeXmlEntities(value) {
  return String(value || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function listZipEntries(buffer) {
  const len = buffer.length;
  const entries = [];
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 65558); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return entries;
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const cdSize = buffer.readUInt32LE(eocd + 12);
  let pos = cdOffset;
  const cdEnd = Math.min(len, cdOffset + cdSize);
  while (pos + 46 <= cdEnd) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) break;
    const compression = buffer.readUInt16LE(pos + 10);
    const compSize = buffer.readUInt32LE(pos + 20);
    const uncompSize = buffer.readUInt32LE(pos + 24);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localHeaderOffset = buffer.readUInt32LE(pos + 42);
    const entryName = buffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    entries.push({ name: entryName, compression, compSize, uncompSize, localHeaderOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readZipEntryBuffer(buffer, entry) {
  if (!entry || entry.localHeaderOffset + 30 > buffer.length) return null;
  const localNameLen = buffer.readUInt16LE(entry.localHeaderOffset + 26);
  const localExtraLen = buffer.readUInt16LE(entry.localHeaderOffset + 28);
  const dataStart = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
  const raw = buffer.subarray(dataStart, Math.min(buffer.length, dataStart + entry.compSize));
  if (entry.compression === 0) return raw;
  if (entry.compression === 8) {
    try { return zlib.inflateRawSync(raw); } catch { return null; }
  }
  return null;
}

function extractBinaryDocText(buffer, ext) {
  if (ext === "docx") {
    const entries = listZipEntries(buffer);
    const docEntry = entries.find((e) => e.name === "word/document.xml");
    const xmlBuf = readZipEntryBuffer(buffer, docEntry);
    if (!xmlBuf) return "";
    const xml = xmlBuf.toString("utf8").replace(/<w:p[^>]*>/g, "\n").replace(/<w:tab[^>]*\/>/g, "\t").replace(/<w:br[^>]*\/>/g, "\n");
    const matches = xml.match(/<w:t[^>]*>[\s\S]*?<\/w:t>|\n|\t/g) || [];
    return matches.map((t) => (t === "\n" || t === "\t" ? t : decodeXmlEntities(t.replace(/<[^>]+>/g, "")))).join("").replace(/\n{3,}/g, "\n\n").trim();
  }
  if (ext === "xlsx") {
    const entries = listZipEntries(buffer);
    const sharedEntry = entries.find((e) => e.name === "xl/sharedStrings.xml");
    const shared = [];
    if (sharedEntry) {
      const sBuf = readZipEntryBuffer(buffer, sharedEntry);
      if (sBuf) {
        for (const blk of (sBuf.toString("utf8").match(/<si[^>]*>[\s\S]*?<\/si>/g) || [])) {
          shared.push((blk.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ""))).join(""));
        }
      }
    }
    const sheets = entries.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const sections = [];
    for (const se of sheets.slice(0, 10)) {
      const buf = readZipEntryBuffer(buffer, se);
      if (!buf) continue;
      const lines = [];
      for (const row of (buf.toString("utf8").match(/<row[^>]*>[\s\S]*?<\/row>/g) || []).slice(0, 300)) {
        const vals = [];
        for (const cell of (row.match(/<c\b[^>]*>[\s\S]*?<\/c>/g) || [])) {
          const tMatch = /\bt="([^"]+)"/.exec(cell);
          const cType = tMatch ? tMatch[1] : "";
          const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(cell);
          const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : "";
          vals.push(cType === "s" && shared[Number(rawVal)] !== undefined ? shared[Number(rawVal)] : rawVal);
        }
        if (vals.some(Boolean)) lines.push(vals.join(","));
      }
      if (lines.length) sections.push(`## ${se.name.split("/").pop()}\n${lines.join("\n")}`);
    }
    return sections.join("\n\n").trim();
  }
  if (ext === "pptx") {
    const entries = listZipEntries(buffer).filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const slides = [];
    for (const se of entries.slice(0, 60)) {
      const buf = readZipEntryBuffer(buffer, se);
      if (!buf) continue;
      const text = (buf.toString("utf8").match(/<a:t[^>]*>[\s\S]*?<\/a:t>/g) || []).map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ""))).join(" ").trim();
      if (text) slides.push(`### ${se.name.split("/").pop()}\n${text}`);
    }
    return slides.join("\n\n").trim();
  }
  if (ext === "zip") {
    const entries = listZipEntries(buffer);
    return entries.slice(0, 200).map((e) => `${e.name} (${e.uncompSize} B)`).join("\n");
  }
  if (ext === "pdf") {
    const latin = buffer.toString("latin1");
    const texts = [];
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match;
    while ((match = streamRegex.exec(latin)) !== null) {
      const dictSlice = latin.slice(Math.max(0, match.index - 240), match.index);
      let decoded = "";
      if (/\/FlateDecode\b/.test(dictSlice)) {
        try { decoded = zlib.inflateSync(Buffer.from(match[1], "latin1")).toString("latin1"); } catch {}
      } else if (!/\/DCTDecode\b|\/JPXDecode\b/.test(dictSlice)) {
        decoded = match[1];
      }
      if (decoded && (decoded.includes("Tj") || decoded.includes("TJ"))) {
        const parts = (decoded.match(/\((?:\\.|[^\\()])*\)/g) || []).map((t) => t.slice(1, -1).replace(/\\([()\\])/g, "$1"));
        const line = parts.join("").replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\uFFFF]/g, " ").trim();
        if (line) texts.push(line);
      }
    }
    return texts.join("\n\n").trim();
  }
  return "";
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
  const allowHostCwd = String(process.env.AGENT_ALLOW_HOST_CWD || "").toLowerCase() === "true";
  const resolved = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(dir, raw);
  if (!allowHostCwd) {
    const insideWorkspace = resolved === dir || resolved.startsWith(`${dir}${path.sep}`);
    if (!insideWorkspace) {
      throw new Error("Host filesystem access is disabled. Stay inside workspace or set AGENT_ALLOW_HOST_CWD=true.");
    }
  }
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

const SELF_RESERVED_PORTS = new Set([20127, 20128]);

function probeTcpHost(host, port, timeoutMs = 900) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch {}
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

async function probeLocalPort(port, timeoutMs = 900) {
  if (await probeTcpHost("127.0.0.1", port, timeoutMs)) {
    return { reachable: true, host: "127.0.0.1" };
  }
  if (await probeTcpHost("::1", port, timeoutMs)) {
    return { reachable: true, host: "::1" };
  }
  return { reachable: false, host: "" };
}

function detectLivePortsForPid(rootPid) {
  if (!Number.isInteger(rootPid) || rootPid <= 0) return [];
  try {
    const pidSet = new Set([rootPid]);
    const psOut = execFileSync("ps", ["-eo", "pid=,ppid="], { encoding: "utf8", timeout: 1200 });
    const childrenByParent = new Map();
    for (const line of psOut.split(/\r?\n/)) {
      const m = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
      if (!m) continue;
      const pid = Number.parseInt(m[1], 10);
      const ppid = Number.parseInt(m[2], 10);
      if (!childrenByParent.has(ppid)) childrenByParent.set(ppid, []);
      childrenByParent.get(ppid).push(pid);
    }
    const queue = [rootPid];
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const kid of childrenByParent.get(cur) || []) {
        if (!pidSet.has(kid)) {
          pidSet.add(kid);
          queue.push(kid);
        }
      }
    }
    const sockets = getListeningSocketsSnapshot();
    const ports = new Set();
    for (const item of sockets) {
      if (item.pids.some((pid) => pidSet.has(pid))) {
        ports.add(item.port);
      }
    }
    return Array.from(ports);
  } catch {
    return [];
  }
}

async function spawnBackgroundProcess(sessionId, command, requestedCwd = "") {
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
  invalidateSessionPortsCache(safeId);

  let resolveEarlyExit = null;
  const earlyExitPromise = new Promise((resolve) => {
    resolveEarlyExit = resolve;
  });

  child.on("exit", (code, signal) => {
    record.status = code === 0 ? "done" : "failed";
    record.exitCode = typeof code === "number" ? code : null;
    record.signal = signal || null;
    record.finishedAt = Date.now();
    try { fs.closeSync(outFd); } catch {}
    resolveEarlyExit?.();
  });

  child.on("error", (err) => {
    record.status = "failed";
    record.exitCode = 1;
    record.finishedAt = Date.now();
    try { fs.appendFileSync(logFullPath, `\n[spawn error] ${err?.message || err}\n`); } catch {}
    try { fs.closeSync(outFd); } catch {}
    resolveEarlyExit?.();
  });

  child.unref();

  await Promise.race([
    earlyExitPromise,
    new Promise((resolve) => setTimeout(resolve, 1200)),
  ]);

  let alive = record.status === "running";
  if (alive && record.pid) {
    try {
      process.kill(record.pid, 0);
    } catch {
      alive = false;
      record.status = "done";
      record.finishedAt = Date.now();
    }
  }

  const detectedPorts = alive ? (invalidateSessionPortsCache(safeId), detectLivePortsForPid(record.pid)) : [];
  const outputTail = readTailLines(logFullPath, 40, 4000);

  return {
    started: alive,
    background: true,
    alive,
    status: record.status,
    exitCode: record.exitCode,
    processId,
    pid: child.pid,
    cwd,
    logPath: logRelPath,
    detectedPorts,
    outputTail,
    note: !alive
      ? "Process exited immediately. Inspect outputTail, fix the root cause, and restart before reporting success."
      : detectedPorts.length > 0
      ? `Process is running and listening on port(s): ${detectedPorts.join(", ")}. Call preview_web({ port: ${detectedPorts[0]} }) to attach live preview.`
      : "Background process is running. Call process_status to check startup logs and detectedPorts once ready.",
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

export function listBackgroundProcesses(sessionId, includeTail = false) {
  const safeId = sanitizeSessionId(sessionId);
  const list = [];
  for (const rec of BG_PROCESSES.values()) {
    if (rec.sessionId !== safeId) continue;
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
    list.push({
      processId: rec.processId,
      pid: rec.pid,
      command: rec.command,
      cwd: rec.cwd,
      status: rec.status,
      alive,
      exitCode: rec.exitCode,
      logPath: rec.logPath,
      startedAt: rec.startedAt,
      elapsedSec: Number((((rec.finishedAt || Date.now()) - rec.startedAt) / 1000).toFixed(1)),
      ...(includeTail ? { outputTail: readTailLines(rec.logFullPath, 40, 4000) } : {}),
    });
  }
  list.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  return list;
}

export function stopBackgroundProcess(sessionId, processId) {
  const safeId = sanitizeSessionId(sessionId);
  const cleanId = String(processId || "").trim();
  if (!cleanId) return { error: "Missing processId parameter" };
  const rec = BG_PROCESSES.get(cleanId);
  if (!rec || rec.sessionId !== safeId) {
    return { error: `Background process not found: ${cleanId}` };
  }
  if (rec.pid && rec.status === "running") {
    try { process.kill(-rec.pid, "SIGTERM"); } catch {
      try { process.kill(rec.pid, "SIGTERM"); } catch {}
    }
    setTimeout(() => {
      if (rec.pid) {
        try {
          process.kill(rec.pid, 0);
          try { process.kill(-rec.pid, "SIGKILL"); } catch {
            try { process.kill(rec.pid, "SIGKILL"); } catch {}
          }
        } catch {}
      }
    }, 2000);
  }
  rec.status = "stopped";
  rec.finishedAt = Date.now();
  invalidateSessionPortsCache(safeId);
  return { stopped: true, processId: rec.processId, pid: rec.pid };
}

export function stopAllSessionProcesses(sessionId) {
  const safeId = sanitizeSessionId(sessionId);
  let stoppedCount = 0;
  for (const [id, rec] of Array.from(BG_PROCESSES.entries())) {
    if (rec.sessionId !== safeId) continue;
    if (rec.status === "running" && rec.pid) {
      const pid = rec.pid;
      try {
        process.kill(-pid, "SIGTERM");
      } catch {
        try { process.kill(pid, "SIGTERM"); } catch {}
      }
      setTimeout(() => {
        try {
          process.kill(pid, 0);
          try { process.kill(-pid, "SIGKILL"); } catch {
            try { process.kill(pid, "SIGKILL"); } catch {}
          }
        } catch {}
      }, 1500);
      stoppedCount += 1;
    }
    BG_PROCESSES.delete(id);
  }
  invalidateSessionPortsCache(safeId);
  return stoppedCount;
}

function runProcessStatus(sessionId, args) {
  const safeId = sanitizeSessionId(sessionId);
  const processId = String(args?.processId || "").trim();
  const tailLines = Number(args?.tailLines || 80);

  if (!processId) {
    const list = listBackgroundProcesses(safeId, false);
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

  const detectedPorts = alive ? detectLivePortsForPid(rec.pid) : [];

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
    detectedPorts,
    elapsedSec: Number((((rec.finishedAt || Date.now()) - rec.startedAt) / 1000).toFixed(1)),
    outputTail: readTailLines(rec.logFullPath, tailLines),
  };
}

async function runTerminal(sessionId, args) {
  const command = String(args?.command || "").trim();
  if (!command) return { error: "Missing command parameter" };
  if (args?.background) {
    return await spawnBackgroundProcess(sessionId, command, args?.cwd);
  }
  return await execInWorkspace(sessionId, command, args?.timeoutMs, args?.cwd);
}

async function runCodeSnippet(sessionId, args) {
  const lang = String(args?.language || "javascript").toLowerCase();
  const code = String(args?.code || "");
  if (!code.trim()) return { error: "Missing code parameter" };
  const { dir } = getSessionDir(sessionId);
  const id = crypto.randomUUID().slice(0, 8);
  const isPython = lang === "python" || lang === "py" || lang === "python3";
  const tmpName = `.run_${id}.${isPython ? "py" : "mjs"}`;
  const fullPath = path.join(dir, tmpName);
  fs.writeFileSync(fullPath, code, "utf8");
  try {
    const cmd = isPython ? `python3 "${tmpName}"` : `node "${tmpName}"`;
    return await execInWorkspace(sessionId, cmd, args?.timeoutMs || 35000);
  } finally {
    try { fs.unlinkSync(fullPath); } catch {}
  }
}

async function runGitTool(sessionId, args) {
  const action = String(args?.action || "status").toLowerCase();
  const cwd = args?.cwd || "workspace";
  if (action === "status") return await execInWorkspace(sessionId, "git status -sb", 15000, cwd);
  if (action === "log") {
    const n = Math.min(30, Math.max(1, Number(args?.limit || 12)));
    return await execInWorkspace(sessionId, `git log -n ${n} --oneline --decorate`, 15000, cwd);
  }
  if (action === "branch") return await execInWorkspace(sessionId, "git branch -a -v", 15000, cwd);
  if (action === "diff") {
    const target = String(args?.target || "").replace(/[^a-zA-Z0-9._/\-~^]/g, "");
    return await execInWorkspace(sessionId, target ? `git diff ${target}` : "git diff --stat && git diff", 20000, cwd);
  }
  if (action === "show") {
    const ref = String(args?.ref || "HEAD").replace(/[^a-zA-Z0-9._/\-~^]/g, "");
    return await execInWorkspace(sessionId, `git show --stat ${ref}`, 15000, cwd);
  }
  return { error: `Unsupported git action: ${action}` };
}

async function runCheckServices(sessionId) {
  const [pm2Res, portsRes] = await Promise.all([
    execInWorkspace(sessionId, "pm2 jlist 2>/dev/null || echo '[]'", 8000, "/").catch(() => null),
    execInWorkspace(sessionId, "ss -tulnp 2>/dev/null | head -n 35 || netstat -tulnp 2>/dev/null | head -n 35", 8000, "/").catch(() => null),
  ]);
  let pm2Apps = [];
  try {
    const parsed = JSON.parse(pm2Res?.stdout || "[]");
    if (Array.isArray(parsed)) {
      pm2Apps = parsed.map((a) => ({
        id: a.pm_id,
        name: a.name,
        status: a.pm2_env?.status,
        restarts: a.pm2_env?.restart_time,
        cpu: a.monit?.cpu,
        memoryMb: Math.round((a.monit?.memory || 0) / (1024 * 1024)),
      }));
    }
  } catch {}
  return {
    pm2Count: pm2Apps.length,
    pm2: pm2Apps,
    listeningPorts: (portsRes?.stdout || "").trim(),
  };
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

function runListFiles(sessionId, args) {
  const pattern = String(args?.pattern || "").trim().toLowerCase();
  const { files, folders } = listWorkspaceEntries(sessionId);
  const matchedFiles = pattern
    ? files.filter((f) => f.path.toLowerCase().includes(pattern) || f.name.toLowerCase().includes(pattern))
    : files;
  const matchedFolders = pattern
    ? folders.filter((d) => d.toLowerCase().includes(pattern))
    : folders;
  return { count: matchedFiles.length, files: matchedFiles, folders: matchedFolders };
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
  const parts = entry.text.split(target);
  const matchCount = parts.length - 1;
  if (!replaceAll && matchCount > 1) {
    return {
      error: `Target snippet matched ${matchCount} locations in ${filePath}. Include more surrounding lines in target to match uniquely, or set replaceAll: true.`,
    };
  }
  const updated = replaceAll ? parts.join(replacement) : entry.text.replace(target, replacement);
  const saved = writeWorkspaceFile(sessionId, filePath, updated);
  return { patched: true, replacements: replaceAll ? matchCount : 1, file: saved };
}

function runCreateFolder(sessionId, args) {
  const rawList = Array.isArray(args?.paths)
    ? args.paths
    : String(args?.path || "").split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  if (rawList.length === 0) return { error: "path or paths is required" };
  const created = [];
  for (const p of rawList) {
    const res = createWorkspaceFolder(sessionId, p);
    created.push(res.folder);
  }
  return { created: true, folders: created };
}

function runMoveFile(sessionId, args) {
  const fromPath = String(args?.from || "").trim();
  const toPath = String(args?.to || "").trim();
  const copyOnly = Boolean(args?.copy);
  if (!fromPath || !toPath) return { error: "from and to paths are required" };
  const res = copyOrMoveWorkspacePath(sessionId, fromPath, toPath, copyOnly);
  return { ok: true, action: copyOnly ? "copied" : "moved", ...res };
}

function runUnarchiveFile(sessionId, args) {
  const archivePath = String(args?.path || "").trim();
  const targetDir = String(args?.targetDir || "").trim();
  if (!archivePath) return { error: "path is required" };
  const res = unarchiveWorkspaceFile(sessionId, archivePath, targetDir);
  return { unarchived: true, ...res };
}

function runArchiveFiles(sessionId, args) {
  const rawName = String(args?.filename || `bundle_${Date.now()}.zip`).trim();
  const zipName = rawName.toLowerCase().endsWith(".zip") ? rawName : `${rawName}.zip`;
  const filterPaths = Array.isArray(args?.paths) && args.paths.length > 0 ? args.paths : null;
  const { buffer, count } = buildWorkspaceZipBuffer(sessionId, filterPaths);
  if (count === 0) return { error: "No matching workspace files to archive" };
  const saved = writeWorkspaceFile(sessionId, zipName, buffer);
  return {
    archived: true,
    fileCount: count,
    file: saved,
    deliverArtifact: args?.deliver !== false ? { ...saved, title: zipName } : null,
  };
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

function runSuggestAgentMode(args) {
  const reason = String(args?.reason || "Tugas ini memerlukan kemampuan penuh mode Agent.").trim();
  const capabilities = Array.isArray(args?.capabilities)
    ? args.capabilities.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 5)
    : [];
  const suggestedPrompt = String(args?.suggestedPrompt || "").trim();
  return {
    suggested: true,
    modeSwitchSuggestion: { reason, capabilities, suggestedPrompt },
  };
}

export function discoverSessionListeningPorts(sessionId) {
  const safeId = sanitizeSessionId(sessionId);
  const cached = SESSION_PORTS_CACHE.get(safeId);
  const now = Date.now();
  if (cached && now - cached.ts < PORTS_CACHE_TTL_MS) {
    return cached.items;
  }

  const found = new Map();
  const procs = listBackgroundProcesses(safeId, false).filter((p) => p.status === "running" && p.alive && p.pid);
  for (const proc of procs) {
    for (const port of detectLivePortsForPid(proc.pid)) {
      if (!found.has(port)) {
        found.set(port, {
          port,
          processId: proc.processId,
          command: proc.command,
          liveSocket: true,
          proxyUrl: `/api/dashboard/chat/preview-proxy/${encodeURIComponent(safeId)}/${port}`,
        });
      }
    }
  }

  try {
    const { dir: sessionDir } = getSessionDir(safeId);
    const resolvedDir = path.resolve(sessionDir);
    const dirPrefix = `${resolvedDir}${path.sep}`;
    const sockets = getListeningSocketsSnapshot();
    for (const item of sockets) {
      if (found.has(item.port)) continue;
      for (const pid of item.pids) {
        const cwd = getProcessCwdSafe(pid);
        if (cwd && (cwd === resolvedDir || cwd.startsWith(dirPrefix))) {
          found.set(item.port, {
            port: item.port,
            processId: `ws_${pid}`,
            command: getProcessCmdlineSafe(pid) || `pid ${pid}`,
            liveSocket: true,
            proxyUrl: `/api/dashboard/chat/preview-proxy/${encodeURIComponent(safeId)}/${item.port}`,
          });
          break;
        }
      }
    }
  } catch {}

  const items = Array.from(found.values());
  SESSION_PORTS_CACHE.set(safeId, { ts: now, items });
  return items;
}

export function getSessionActivePorts(sessionId) {
  return discoverSessionListeningPorts(sessionId).map((item) => item.port);
}

async function runPreviewWeb(sessionId, args) {
  const safeId = sanitizeSessionId(sessionId);
  const livePort = args?.port !== undefined && args?.port !== null ? Number.parseInt(String(args.port), 10) : NaN;
  if (Number.isInteger(livePort) && livePort >= 1024 && livePort <= 65535 && livePort !== 20127 && livePort !== 20128) {
    const sessionPorts = getSessionActivePorts(safeId);
    if (!sessionPorts.includes(livePort)) {
      return {
        previewReady: false,
        port: livePort,
        activeSessionPorts: sessionPorts,
        error: sessionPorts.length > 0
          ? `Port ${livePort} is not owned by a running process in this workspace session. Active session port(s): ${sessionPorts.join(", ")}.`
          : `Port ${livePort} is not running in this workspace session. Start the server with run_terminal(background=true), verify alive=true and detectedPorts, then call preview_web({ port }).`,
      };
    }
    const probe = await probeLocalPort(livePort, 1500);
    if (!probe.reachable) {
      return {
        previewReady: false,
        port: livePort,
        error: `No web server is currently listening on localhost:${livePort}. Start the server with run_terminal(background=true), confirm alive=true and detectedPorts via process_status, then call preview_web({ port: ${livePort} }) again.`,
      };
    }
    const rawUrlPath = String(args?.urlPath || "/").trim();
    const urlPath = rawUrlPath.startsWith("/") ? rawUrlPath : `/${rawUrlPath}`;
    const proxyUrl = `/api/dashboard/chat/preview-proxy/${encodeURIComponent(safeId)}/${livePort}${urlPath === "/" ? "" : urlPath}`;
    const title = String(args?.title || `localhost:${livePort}${urlPath === "/" ? "" : urlPath}`).trim();
    return {
      previewReady: true,
      port: livePort,
      host: probe.host,
      urlPath,
      proxyUrl,
      deliverArtifact: {
        id: `live_port_${livePort}`,
        name: `localhost:${livePort}`,
        title,
        ext: "html",
        kind: "preview",
        livePreview: true,
        livePort,
        urlPath,
        url: proxyUrl,
      },
    };
  }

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
      sources: [{ title, url: res.url || url, snippet: text.slice(0, 200) }],
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function runWebSearch(args) {
  const query = String(args?.query || "").trim();
  const limit = Math.min(10, Math.max(1, Number(args?.max_results || 6)));
  if (!query) return { error: "Missing query parameter" };

  try {
    const port = process.env.PORT || 20127;
    const internalRes = await fetch(`http://127.0.0.1:${port}/api/v1/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, max_results: limit }),
      signal: AbortSignal.timeout(8000),
    });
    if (internalRes.ok) {
      const data = await internalRes.json().catch(() => null);
      const rawItems = Array.isArray(data?.results) ? data.results : Array.isArray(data?.data) ? data.data : [];
      const mapped = rawItems
        .map((item) => ({
          title: String(item.title || item.name || "").trim(),
          url: String(item.url || item.link || "").trim(),
          snippet: String(item.snippet || item.content || item.description || "").trim().slice(0, 260),
        }))
        .filter((x) => x.title && x.url)
        .slice(0, limit);
      if (mapped.length > 0) {
        return { query, engine: "gateway", count: mapped.length, results: mapped, sources: mapped };
      }
    }
  } catch {}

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
    return { query, engine: "duckduckgo", count: results.length, results, sources: results };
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
    if (["pdf", "docx", "xlsx", "pptx", "zip"].includes(entry.ext)) {
      const extracted = extractBinaryDocText(entry.buffer, entry.ext);
      if (extracted) {
        const truncated = extracted.length > MAX_READ_CHARS;
        return {
          path: entry.path,
          size: entry.size,
          ext: entry.ext,
          truncated,
          content: truncated ? `${extracted.slice(0, MAX_READ_CHARS)}\n[Truncated]` : extracted,
        };
      }
    }
    return { path: entry.path, size: entry.size, kind: entry.kind, mimeType: entry.mimeType, note: "Binary media file; use send_file to deliver in chat." };
  }
  const startLine = Number(args?.startLine || args?.line_start || 0);
  const endLine = Number(args?.endLine || args?.line_end || 0);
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
  const deliver = Boolean(args?.deliver);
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

export async function executeAgentTool({ name, arguments: args = {}, sessionId = "default", ip = "" }) {
  const cleanName = String(name || "").trim();
  const safeSession = sanitizeSessionId(sessionId);
  const safeArgs = args && typeof args === "object" ? args : {};

  let result;
  if (cleanName === "update_plan") result = runUpdatePlan(safeArgs);
  else if (cleanName === "vps_info") result = await runVpsInfo(safeSession);
  else if (cleanName === "check_services") result = await runCheckServices(safeSession);
  else if (cleanName === "git_tool") result = await runGitTool(safeSession, safeArgs);
  else if (cleanName === "run_code") result = await runCodeSnippet(safeSession, safeArgs);
  else if (cleanName === "save_memory") result = { saved: true, memory: saveMemory(safeArgs) };
  else if (cleanName === "search_memory") result = { memories: safeArgs?.query ? searchMemories(safeArgs.query) : listMemories().slice(0, 25) };
  else if (cleanName === "run_terminal") result = await runTerminal(safeSession, safeArgs);
  else if (cleanName === "process_status") result = runProcessStatus(safeSession, safeArgs);
  else if (cleanName === "stop_process") result = stopBackgroundProcess(safeSession, safeArgs?.processId);
  else if (cleanName === "install_package") result = await runInstallPackage(safeSession, safeArgs);
  else if (cleanName === "run_tests") result = await runTests(safeSession, safeArgs);
  else if (cleanName === "preview_web") result = await runPreviewWeb(safeSession, safeArgs);
  else if (cleanName === "suggest_agent_mode") result = runSuggestAgentMode(safeArgs);
  else if (cleanName === "generate_image") result = await runGenerateImage(safeSession, safeArgs);
  else if (cleanName === "http_request") result = await runHttpRequest(safeArgs);
  else if (cleanName === "web_search") result = await runWebSearch(safeArgs);
  else if (cleanName === "web_fetch") result = await runWebFetch(safeArgs);
  else if (cleanName === "router_status") result = await runRouterStatus();
  else if (cleanName === "calculator") result = runCalculator(safeArgs);
  else if (cleanName === "current_time") result = runCurrentTime();
  else if (cleanName === "list_files") result = runListFiles(safeSession, safeArgs);
  else if (cleanName === "grep_search") result = runGrepSearch(safeSession, safeArgs);
  else if (cleanName === "read_file") result = runReadFile(safeSession, safeArgs);
  else if (cleanName === "write_file") result = runWriteFile(safeSession, safeArgs);
  else if (cleanName === "create_folder") result = runCreateFolder(safeSession, safeArgs);
  else if (cleanName === "patch_file") result = runPatchFile(safeSession, safeArgs);
  else if (cleanName === "move_file") result = runMoveFile(safeSession, safeArgs);
  else if (cleanName === "archive_files") result = runArchiveFiles(safeSession, safeArgs);
  else if (cleanName === "unarchive_file") result = runUnarchiveFile(safeSession, safeArgs);
  else if (cleanName === "delete_file") result = deleteWorkspaceFile(safeSession, safeArgs?.path || "");
  else if (cleanName === "send_file") result = runSendFile(safeSession, safeArgs);
  else if (cleanName === "generate_svg") result = runGenerateSvg(safeSession, safeArgs);
  else if (cleanName === "list_skills") result = { skills: listAgentSkills() };
  else if (cleanName === "read_skill") result = { skill: getAgentSkill(safeArgs?.slug || "") };
  else if (cleanName === "install_skill") result = { installed: true, skill: await installAgentSkill(safeArgs) };
  else if (cleanName === "patch_skill") result = { ok: true, ...patchAgentSkill(safeArgs) };
  else throw new Error(`Unknown tool: ${cleanName}`);

  const artifact = result?.deliverArtifact || null;
  const plan = result?.plan || null;
  const sources = Array.isArray(result?.sources) ? result.sources : null;
  const modeSwitchSuggestion = result?.modeSwitchSuggestion || null;
  if (result && ("deliverArtifact" in result || "sources" in result || "modeSwitchSuggestion" in result)) {
    const { deliverArtifact, sources: _src, modeSwitchSuggestion: _ms, ...rest } = result;
    result = rest;
  }

  if (["run_terminal", "run_code", "install_package", "install_skill", "delete_file", "stop_process"].includes(cleanName)) {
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

  return { ok: !result?.error, name: cleanName, result, artifact, plan, sources, modeSwitchSuggestion };
}
