import { NextResponse } from "next/server";
import zlib from "node:zlib";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_OUTPUT_CHARS = 120000;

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
  const eocdSig = 0x06054b50;
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 65558); i--) {
    if (buffer.readUInt32LE(i) === eocdSig) {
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

function extractZipEntry(buffer, targetName) {
  const entries = listZipEntries(buffer);
  const hit = entries.find((e) => e.name === targetName);
  if (hit) return readZipEntryBuffer(buffer, hit);
  let offset = 0;
  const len = buffer.length;
  while (offset + 30 <= len) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) break;
    const compression = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const entryName = buffer.subarray(nameStart, nameStart + nameLen).toString("utf8");
    const dataEnd = dataStart + compressedSize;
    if (compressedSize > 0 && dataEnd <= len) {
      if (entryName === targetName) {
        const raw = buffer.subarray(dataStart, dataEnd);
        if (compression === 0) return raw;
        if (compression === 8) return zlib.inflateRawSync(raw);
        return null;
      }
      offset = dataEnd;
    } else {
      break;
    }
  }
  return null;
}

function extractDocxText(buffer) {
  const xmlBuf = extractZipEntry(buffer, "word/document.xml");
  if (!xmlBuf) return "";
  const xml = xmlBuf.toString("utf8");
  const withBreaks = xml
    .replace(/<w:p[^>]*>/g, "\n")
    .replace(/<w:tab[^>]*\/>/g, "\t")
    .replace(/<w:br[^>]*\/>/g, "\n");
  const textMatches = withBreaks.match(/<w:t[^>]*>[\s\S]*?<\/w:t>|\n|\t/g) || [];
  const joined = textMatches
    .map((token) => (token === "\n" || token === "\t" ? token : decodeXmlEntities(token.replace(/<[^>]+>/g, ""))))
    .join("");
  return joined.replace(/\n{3,}/g, "\n\n").trim();
}

function extractXlsxText(buffer) {
  const entries = listZipEntries(buffer);
  const sharedEntry = entries.find((e) => e.name === "xl/sharedStrings.xml");
  const sharedStrings = [];
  if (sharedEntry) {
    const sBuf = readZipEntryBuffer(buffer, sharedEntry);
    if (sBuf) {
      const sXml = sBuf.toString("utf8");
      const siBlocks = sXml.match(/<si[^>]*>[\s\S]*?<\/si>/g) || [];
      for (const blk of siBlocks) {
        const tMatches = blk.match(/<t[^>]*>[\s\S]*?<\/t>/g) || [];
        sharedStrings.push(tMatches.map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ""))).join(""));
      }
    }
  }
  const sheetEntries = entries
    .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const sections = [];
  for (const se of sheetEntries.slice(0, 12)) {
    const buf = readZipEntryBuffer(buffer, se);
    if (!buf) continue;
    const xml = buf.toString("utf8");
    const rowBlocks = xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) || [];
    const lines = [];
    for (const row of rowBlocks.slice(0, 400)) {
      const cellMatches = row.match(/<c\b[^>]*>[\s\S]*?<\/c>/g) || [];
      const vals = [];
      for (const cell of cellMatches) {
        const typeMatch = /\bt="([^"]+)"/.exec(cell);
        const cellType = typeMatch ? typeMatch[1] : "";
        if (cellType === "inlineStr") {
          const tMatches = cell.match(/<t[^>]*>[\s\S]*?<\/t>/g) || [];
          vals.push(tMatches.map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ""))).join(""));
        } else {
          const vMatch = /<v[^>]*>([\s\S]*?)<\/v>/.exec(cell);
          const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : "";
          if (cellType === "s") {
            const idx = Number(rawVal);
            vals.push(Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : rawVal);
          } else {
            vals.push(rawVal);
          }
        }
      }
      if (vals.some((v) => v !== "")) {
        lines.push(vals.map((v) => (v.includes(",") ? `"${v.replace(/"/g, "\"\"")}"` : v)).join(","));
      }
    }
    if (lines.length > 0) {
      const sheetName = se.name.replace(/^xl\/worksheets\//, "").replace(/\.xml$/i, "");
      sections.push(`## ${sheetName}\n${lines.join("\n")}`);
    }
  }
  return sections.join("\n\n").trim();
}

function extractPptxText(buffer) {
  const entries = listZipEntries(buffer)
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const slides = [];
  for (const se of entries.slice(0, 80)) {
    const buf = readZipEntryBuffer(buffer, se);
    if (!buf) continue;
    const xml = buf.toString("utf8");
    const tMatches = xml.match(/<a:t[^>]*>[\s\S]*?<\/a:t>/g) || [];
    const text = tMatches.map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ""))).join(" ").replace(/\s+/g, " ").trim();
    if (text) {
      const slideNum = se.name.match(/slide(\d+)/i)?.[1] || "";
      slides.push(`### Slide ${slideNum}\n${text}`);
    }
  }
  return slides.join("\n\n").trim();
}

function extractZipSummary(buffer) {
  const entries = listZipEntries(buffer);
  if (entries.length === 0) return "";
  const lines = [`ZIP Archive (${entries.length} entries):`];
  for (const e of entries.slice(0, 200)) {
    lines.push(`- ${e.name} (${e.uncompSize} B)`);
  }
  const textExts = new Set(["md", "txt", "json", "js", "ts", "py", "html", "css", "csv", "yaml", "yml", "xml", "sh", "sql"]);
  let previewBudget = 24000;
  for (const e of entries) {
    if (previewBudget <= 0) break;
    if (e.name.endsWith("/") || e.uncompSize > 16000) continue;
    const ext = e.name.includes(".") ? e.name.split(".").pop().toLowerCase() : "";
    if (!textExts.has(ext)) continue;
    const raw = readZipEntryBuffer(buffer, e);
    if (!raw) continue;
    const snippet = raw.toString("utf8").slice(0, Math.min(4000, previewBudget));
    previewBudget -= snippet.length;
    lines.push(`\n--- ${e.name} ---\n${snippet}`);
  }
  return lines.join("\n").trim();
}

function decodePdfLiteral(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[++i];
      if (next === "n") out += "\n";
      else if (next === "r") out += "\r";
      else if (next === "t") out += "\t";
      else if (next === "b") out += "\b";
      else if (next === "f") out += "\f";
      else if (next === "(" || next === ")" || next === "\\") out += next;
      else if (/[0-7]/.test(next)) {
        let oct = next;
        if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) oct += raw[++i];
        if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) oct += raw[++i];
        out += String.fromCharCode(parseInt(oct, 8));
      } else {
        out += next;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function decodePdfHex(hexStr) {
  const clean = hexStr.replace(/\s+/g, "");
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = [];
  for (let i = 0; i < padded.length; i += 2) {
    const val = parseInt(padded.slice(i, i + 2), 16);
    if (!Number.isNaN(val)) bytes.push(val);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  return Buffer.from(bytes).toString("latin1");
}

function parsePdfContentStrings(content) {
  const chunks = [];
  const btRegex = /BT[\s\S]*?ET/g;
  const blocks = content.match(btRegex) || [content];
  for (const block of blocks) {
    const parts = [];
    const tokenRegex = /\((?:\\.|[^\\()])*\)|<[0-9a-fA-F\s]+>|\bT\*\b|\bTD\b|\bTd\b/g;
    let m;
    while ((m = tokenRegex.exec(block)) !== null) {
      const tok = m[0];
      if (tok.startsWith("(") && tok.endsWith(")")) {
        parts.push(decodePdfLiteral(tok.slice(1, -1)));
      } else if (tok.startsWith("<") && tok.endsWith(">")) {
        parts.push(decodePdfHex(tok.slice(1, -1)));
      } else if (tok === "T*" || tok === "TD" || tok === "Td") {
        parts.push("\n");
      }
    }
    const line = parts.join("").replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\uFFFF]/g, " ").trim();
    if (line) chunks.push(line);
  }
  return chunks.join("\n");
}

function extractPdfText(buffer) {
  const latin = buffer.toString("latin1");
  const texts = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRegex.exec(latin)) !== null) {
    const startOffset = match.index;
    const dictSlice = latin.slice(Math.max(0, startOffset - 240), startOffset);
    const streamRaw = Buffer.from(match[1], "latin1");
    let decoded = "";
    if (/\/FlateDecode\b/.test(dictSlice)) {
      try {
        decoded = zlib.inflateSync(streamRaw).toString("latin1");
      } catch {
        try {
          decoded = zlib.inflateRawSync(streamRaw).toString("latin1");
        } catch {
          decoded = "";
        }
      }
    } else if (!/\/DCTDecode\b|\/JPXDecode\b|\/JBIG2Decode\b|\/CCITTFaxDecode\b/.test(dictSlice)) {
      decoded = match[1];
    }
    if (decoded && (decoded.includes("Tj") || decoded.includes("TJ") || decoded.includes("BT"))) {
      const parsed = parsePdfContentStrings(decoded);
      if (parsed) texts.push(parsed);
    }
  }
  return texts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File exceeds 25MB limit" }, { status: 413 });
    }
    const name = String(file.name || "document");
    const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
    const buffer = Buffer.from(await file.arrayBuffer());
    let text = "";
    let note = "";

    if (ext === "docx") {
      text = extractDocxText(buffer);
      if (!text) note = "Could not extract text from DOCX file.";
    } else if (ext === "xlsx") {
      text = extractXlsxText(buffer);
      if (!text) note = "Could not extract sheets from XLSX file.";
    } else if (ext === "pptx") {
      text = extractPptxText(buffer);
      if (!text) note = "Could not extract slide text from PPTX file.";
    } else if (ext === "zip") {
      text = extractZipSummary(buffer);
      if (!text) note = "Empty or unreadable ZIP archive.";
    } else if (ext === "pdf" || file.type === "application/pdf") {
      text = extractPdfText(buffer);
      if (!text) {
        note = "PDF appears to be image-based or uses custom font encoding; extracted minimal text.";
      }
    } else {
      text = buffer.toString("utf8");
    }

    const truncated = text.length > MAX_OUTPUT_CHARS;
    const finalText = truncated ? `${text.slice(0, MAX_OUTPUT_CHARS)}\n\n[Truncated at ${MAX_OUTPUT_CHARS} chars]` : text;

    return NextResponse.json({
      name,
      ext,
      size: file.size,
      chars: text.length,
      truncated,
      text: finalText,
      note: note || null,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error?.message || "Failed to extract document text" },
      { status: 500 }
    );
  }
}
