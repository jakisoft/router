import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { resolveDataDir } from "./dataDir";

const WORKSPACE_ROOT = process.env.AGENT_WORKSPACE_DIR || path.join(resolveDataDir(), "agent-workspace");
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES_PER_SESSION = 400;
const MAX_ZIP_TOTAL_BYTES = 80 * 1024 * 1024;

const BLOCKED_EXTERNAL_PATH_PATTERNS = [
  /^\/etc\/(shadow|gshadow|sudoers|master\.passwd)/i,
  /\/\.ssh\//i,
  /\/(id_rsa|id_ed25519|id_ecdsa|authorized_keys)$/i,
  /\/\.env(\.|$)/i,
  /\/\.gnupg\//i,
  /\/proc\//i,
  /\/sys\//i,
  /\/dev\//i,
];

const MIME_BY_EXT = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  opus: "audio/opus",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
  gz: "application/gzip",
  tgz: "application/gzip",
  tar: "application/x-tar",
  md: "text/markdown; charset=utf-8",
  markdown: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  tsv: "text/tab-separated-values; charset=utf-8",
  json: "application/json; charset=utf-8",
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  scss: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  cjs: "text/javascript; charset=utf-8",
  ts: "text/plain; charset=utf-8",
  tsx: "text/plain; charset=utf-8",
  jsx: "text/plain; charset=utf-8",
  py: "text/plain; charset=utf-8",
  sql: "text/plain; charset=utf-8",
  yaml: "text/yaml; charset=utf-8",
  yml: "text/yaml; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  sh: "text/plain; charset=utf-8",
  log: "text/plain; charset=utf-8",
};

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif", "svg"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"]);
const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "mkv"]);
const TEXT_EXTS = new Set(["md", "markdown", "txt", "csv", "tsv", "json", "html", "htm", "css", "scss", "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "go", "rs", "java", "c", "cpp", "h", "sh", "bash", "zsh", "sql", "yaml", "yml", "xml", "log", "ini", "toml", "env", "svg", "mermaid", "mmd"]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function sanitizeSessionId(sessionId) {
  const clean = String(sessionId || "default").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return clean || "default";
}

export function sanitizeRelativePath(inputPath) {
  const raw = String(inputPath || "").replace(/\\/g, "/").trim().replace(/^\/+/, "").replace(/\/+$/, "");
  if (!raw || raw.includes("..") || raw.includes("\0")) {
    throw new Error("Invalid file path");
  }
  const parts = raw.split("/").filter(Boolean).map((seg) => seg.replace(/[^a-zA-Z0-9._ -]/g, "_").trim());
  if (parts.length === 0 || parts.some((p) => !p || p === "." || p === "..")) {
    throw new Error("Invalid file path");
  }
  return parts.join("/");
}

export function getExtension(filename = "") {
  const idx = String(filename).lastIndexOf(".");
  return idx === -1 ? "" : String(filename).slice(idx + 1).toLowerCase();
}

export function getMimeType(filename = "") {
  return MIME_BY_EXT[getExtension(filename)] || "application/octet-stream";
}

export function getMediaKind(filename = "") {
  const ext = getExtension(filename);
  if (IMAGE_EXTS.has(ext)) return "image";
  if (AUDIO_EXTS.has(ext)) return "audio";
  if (VIDEO_EXTS.has(ext)) return "video";
  return "document";
}

export function isTextFile(filename = "") {
  return TEXT_EXTS.has(getExtension(filename));
}

export function getSessionDir(sessionId) {
  const safeId = sanitizeSessionId(sessionId);
  const dir = path.resolve(WORKSPACE_ROOT, safeId);
  fs.mkdirSync(dir, { recursive: true });
  return { safeId, dir };
}

export function resolveWorkspaceFile(sessionId, relPath) {
  const { safeId, dir } = getSessionDir(sessionId);
  const safeRel = sanitizeRelativePath(relPath);
  const fullPath = path.resolve(dir, safeRel);
  if (!fullPath.startsWith(`${dir}${path.sep}`) && fullPath !== dir) {
    throw new Error("Path outside workspace");
  }
  return { safeId, dir, safeRel, fullPath };
}

export function buildFileUrl(sessionId, relPath, download = false) {
  const safeId = sanitizeSessionId(sessionId);
  const safeRel = sanitizeRelativePath(relPath);
  return `/api/dashboard/chat/workspace/file?sessionId=${encodeURIComponent(safeId)}&path=${encodeURIComponent(safeRel)}${download ? "&download=1" : ""}`;
}

export function listWorkspaceEntries(sessionId) {
  const { safeId, dir } = getSessionDir(sessionId);
  const files = [];
  const folders = [];

  function walk(currentDir, prefix = "") {
    if (!fs.existsSync(currentDir)) return;
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".pylibs") continue;
      if (files.length >= MAX_FILES_PER_SESSION) return;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        folders.push(rel);
        walk(full, rel);
      } else if (entry.isFile()) {
        const stat = fs.statSync(full);
        const ext = getExtension(entry.name);
        files.push({
          name: entry.name,
          path: rel,
          ext,
          size: stat.size,
          kind: getMediaKind(entry.name),
          mimeType: getMimeType(entry.name),
          updatedAt: stat.mtime.toISOString(),
          url: buildFileUrl(safeId, rel, false),
          downloadUrl: buildFileUrl(safeId, rel, true),
        });
      }
    }
  }

  walk(dir);
  files.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  folders.sort((a, b) => a.localeCompare(b));
  return { files, folders };
}

export function listWorkspaceFiles(sessionId) {
  return listWorkspaceEntries(sessionId).files;
}

export function createWorkspaceFolder(sessionId, relPath) {
  const { safeRel, fullPath } = resolveWorkspaceFile(sessionId, relPath);
  if (fs.existsSync(fullPath) && !fs.statSync(fullPath).isDirectory()) {
    throw new Error(`A file already exists at ${safeRel}`);
  }
  fs.mkdirSync(fullPath, { recursive: true });
  return { folder: safeRel };
}

export function writeWorkspaceFile(sessionId, relPath, dataBufferOrString) {
  const existing = listWorkspaceFiles(sessionId);
  const { safeId, safeRel, fullPath } = resolveWorkspaceFile(sessionId, relPath);
  const existsAlready = fs.existsSync(fullPath);
  if (existsAlready && fs.statSync(fullPath).isDirectory()) {
    throw new Error(`Target is a folder: ${safeRel}`);
  }
  if (!existsAlready && existing.length >= MAX_FILES_PER_SESSION) {
    throw new Error(`Workspace file limit reached (${MAX_FILES_PER_SESSION})`);
  }
  const buf = Buffer.isBuffer(dataBufferOrString)
    ? dataBufferOrString
    : Buffer.from(String(dataBufferOrString ?? ""), "utf8");
  if (buf.length > MAX_FILE_BYTES) {
    throw new Error("File exceeds 25MB workspace limit");
  }
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, buf);
  const stat = fs.statSync(fullPath);
  const name = path.basename(safeRel);
  const ext = getExtension(name);
  return {
    name,
    path: safeRel,
    ext,
    size: stat.size,
    kind: getMediaKind(name),
    mimeType: getMimeType(name),
    updatedAt: stat.mtime.toISOString(),
    url: buildFileUrl(safeId, safeRel, false),
    downloadUrl: buildFileUrl(safeId, safeRel, true),
  };
}

export function copyExternalFileToWorkspace(sessionId, externalPath, targetRelPath = "") {
  const resolved = path.resolve(String(externalPath || "").trim());
  if (!resolved || !fs.existsSync(resolved)) {
    throw new Error(`File not found: ${resolved}`);
  }
  for (const pattern of BLOCKED_EXTERNAL_PATH_PATTERNS) {
    if (pattern.test(resolved)) {
      throw new Error("Blocked access to sensitive system file");
    }
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error("Target path is not a file");
  }
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error("External file exceeds 25MB limit");
  }
  const destRel = targetRelPath ? sanitizeRelativePath(targetRelPath) : sanitizeRelativePath(`delivered/${path.basename(resolved)}`);
  const buf = fs.readFileSync(resolved);
  return writeWorkspaceFile(sessionId, destRel, buf);
}

export function readWorkspaceFile(sessionId, relPath) {
  const { safeId, safeRel, fullPath } = resolveWorkspaceFile(sessionId, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${safeRel}`);
  }
  const stat = fs.statSync(fullPath);
  if (!stat.isFile()) {
    throw new Error("Target is not a file");
  }
  const buffer = fs.readFileSync(fullPath);
  const name = path.basename(safeRel);
  const ext = getExtension(name);
  return {
    name,
    path: safeRel,
    ext,
    size: stat.size,
    kind: getMediaKind(name),
    mimeType: getMimeType(name),
    buffer,
    text: isTextFile(name) ? buffer.toString("utf8") : null,
    url: buildFileUrl(safeId, safeRel, false),
    downloadUrl: buildFileUrl(safeId, safeRel, true),
  };
}

export function copyOrMoveWorkspacePath(sessionId, fromRelPath, toRelPath, copy = false) {
  const src = resolveWorkspaceFile(sessionId, fromRelPath);
  const dst = resolveWorkspaceFile(sessionId, toRelPath);
  if (!fs.existsSync(src.fullPath)) {
    throw new Error(`Source not found: ${src.safeRel}`);
  }
  if (src.fullPath === dst.fullPath) {
    return { type: fs.statSync(src.fullPath).isDirectory() ? "folder" : "file", from: src.safeRel, to: dst.safeRel };
  }
  const srcStat = fs.statSync(src.fullPath);
  if (srcStat.isDirectory() && dst.fullPath.startsWith(`${src.fullPath}${path.sep}`)) {
    throw new Error("Cannot move or copy a folder inside itself");
  }
  fs.mkdirSync(path.dirname(dst.fullPath), { recursive: true });
  if (srcStat.isDirectory()) {
    if (copy) {
      fs.cpSync(src.fullPath, dst.fullPath, { recursive: true, force: true });
    } else {
      fs.renameSync(src.fullPath, dst.fullPath);
    }
    return { type: "folder", from: src.safeRel, to: dst.safeRel, copied: Boolean(copy) };
  }
  const buf = fs.readFileSync(src.fullPath);
  const saved = writeWorkspaceFile(sessionId, dst.safeRel, buf);
  if (!copy && src.fullPath !== dst.fullPath) {
    fs.unlinkSync(src.fullPath);
  }
  return { type: "file", from: src.safeRel, to: dst.safeRel, copied: Boolean(copy), file: saved };
}

export function deleteWorkspaceFile(sessionId, relPath) {
  const { safeRel, fullPath, dir } = resolveWorkspaceFile(sessionId, relPath);
  if (fullPath === dir) {
    throw new Error("Cannot delete workspace root");
  }
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Path not found: ${safeRel}`);
  }
  const isDir = fs.statSync(fullPath).isDirectory();
  fs.rmSync(fullPath, { recursive: true, force: true });
  return { deleted: safeRel, type: isDir ? "folder" : "file" };
}

export function deleteSessionWorkspace(sessionId) {
  const safeId = sanitizeSessionId(sessionId);
  const root = path.resolve(WORKSPACE_ROOT);
  const target = path.resolve(root, safeId);
  if (!target.startsWith(`${root}${path.sep}`) || target === root) {
    return { cleaned: false };
  }
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
    return { cleaned: true, path: safeId };
  }
  return { cleaned: false };
}

export function buildWorkspaceZipBuffer(sessionId, filterPaths = null) {
  const files = listWorkspaceFiles(sessionId);
  const cleanFilters = Array.isArray(filterPaths) && filterPaths.length > 0
    ? filterPaths.map((p) => String(p || "").replace(/^\/+|\/+$/g, "")).filter(Boolean)
    : null;
  const selected = cleanFilters
    ? files.filter((f) => cleanFilters.some((fp) => f.path === fp || f.path.startsWith(`${fp}/`)))
    : files;

  const localParts = [];
  const centralParts = [];
  let offset = 0;
  let totalRaw = 0;
  let count = 0;

  for (const item of selected) {
    let entry;
    try {
      entry = readWorkspaceFile(sessionId, item.path);
    } catch {
      continue;
    }
    if (totalRaw + entry.buffer.length > MAX_ZIP_TOTAL_BYTES) break;
    totalRaw += entry.buffer.length;

    const nameBuf = Buffer.from(entry.path, "utf8");
    const rawBuf = entry.buffer;
    const crc = crc32(rawBuf);
    let compBuf = rawBuf;
    let method = 0;
    if (rawBuf.length > 128 && isTextFile(entry.name)) {
      try {
        const deflated = zlib.deflateRawSync(rawBuf, { level: 6 });
        if (deflated.length < rawBuf.length) {
          compBuf = deflated;
          method = 8;
        }
      } catch {}
    }

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt16LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compBuf.length;
    count += 1;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return {
    buffer: Buffer.concat([...localParts, centralBuf, eocd]),
    count,
  };
}

function extractZipBufferToWorkspace(sessionId, zipBuf, targetPrefix = "") {
  let eocdPos = -1;
  const minPos = Math.max(0, zipBuf.length - 65558);
  for (let i = zipBuf.length - 22; i >= minPos; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos === -1) {
    throw new Error("Invalid or corrupt ZIP archive");
  }

  const totalEntries = zipBuf.readUInt16LE(eocdPos + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdPos + 16);
  let ptr = cdOffset;
  const extractedFiles = [];
  const extractedFolders = [];
  let totalBytes = 0;

  for (let idx = 0; idx < totalEntries && ptr + 46 <= zipBuf.length; idx++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = zipBuf.readUInt16LE(ptr + 10);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const uncompSize = zipBuf.readUInt32LE(ptr + 24);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localOffset = zipBuf.readUInt32LE(ptr + 42);
    const rawName = zipBuf.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8");
    ptr += 46 + nameLen + extraLen + commentLen;

    if (!rawName || rawName.startsWith("__MACOSX/") || rawName.includes("..")) continue;
    const isDirEntry = rawName.endsWith("/");
    const cleanEntry = rawName.replace(/^\/+|\/+$/g, "");
    if (!cleanEntry) continue;
    const destRel = targetPrefix ? `${targetPrefix}/${cleanEntry}` : cleanEntry;

    if (isDirEntry) {
      try {
        createWorkspaceFolder(sessionId, destRel);
        extractedFolders.push(destRel);
      } catch {}
      continue;
    }

    if (totalBytes + uncompSize > MAX_ZIP_TOTAL_BYTES) break;
    if (localOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localOffset) !== 0x04034b50) continue;
    const lNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const lExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);

    let outBuf;
    if (method === 0) {
      outBuf = compData;
    } else if (method === 8) {
      outBuf = zlib.inflateRawSync(compData);
    } else {
      continue;
    }

    totalBytes += outBuf.length;
    const saved = writeWorkspaceFile(sessionId, destRel, outBuf);
    extractedFiles.push(saved.path);
  }

  return { extractedFiles, extractedFolders, count: extractedFiles.length };
}

export function unarchiveWorkspaceFile(sessionId, archiveRelPath, targetDir = "") {
  const entry = readWorkspaceFile(sessionId, archiveRelPath);
  const lower = entry.name.toLowerCase();
  const cleanTarget = targetDir ? sanitizeRelativePath(targetDir) : "";

  if (lower.endsWith(".zip")) {
    return extractZipBufferToWorkspace(sessionId, entry.buffer, cleanTarget);
  }

  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz") || lower.endsWith(".tar")) {
    const { fullPath: archiveFull, dir: wsDir } = resolveWorkspaceFile(sessionId, entry.path);
    const destFull = cleanTarget ? resolveWorkspaceFile(sessionId, cleanTarget).fullPath : wsDir;
    fs.mkdirSync(destFull, { recursive: true });
    const listFlag = lower.endsWith(".tar") ? "-tf" : "-tzf";
    const listing = execFileSync("tar", [listFlag, archiveFull], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
    const members = listing.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    for (const m of members) {
      if (m.startsWith("/") || m.includes("..")) {
        throw new Error(`Unsafe archive entry blocked: ${m}`);
      }
    }
    const extractFlag = lower.endsWith(".tar") ? "-xf" : "-xzf";
    execFileSync("tar", [extractFlag, archiveFull, "-C", destFull, "--no-same-owner", "--no-same-permissions"], {
      timeout: 20000,
    });
    return {
      extractedFiles: members.filter((m) => !m.endsWith("/")).map((m) => (cleanTarget ? `${cleanTarget}/${m}` : m)),
      extractedFolders: members.filter((m) => m.endsWith("/")).map((m) => (cleanTarget ? `${cleanTarget}/${m.replace(/\/+$/, "")}` : m.replace(/\/+$/, ""))),
      count: members.filter((m) => !m.endsWith("/")).length,
    };
  }

  throw new Error("Unsupported archive format (use .zip, .tar.gz, .tgz, or .tar)");
}
