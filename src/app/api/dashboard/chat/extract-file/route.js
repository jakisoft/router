import { NextResponse } from "next/server";
import zlib from "node:zlib";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_OUTPUT_CHARS = 100000;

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

function extractZipEntry(buffer, targetName) {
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
  const eocdSig = 0x06054b50;
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 65558); i--) {
    if (buffer.readUInt32LE(i) === eocdSig) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return null;
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const cdSize = buffer.readUInt32LE(eocd + 12);
  let pos = cdOffset;
  const cdEnd = Math.min(len, cdOffset + cdSize);
  while (pos + 46 <= cdEnd) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) break;
    const compression = buffer.readUInt16LE(pos + 10);
    const compSize = buffer.readUInt32LE(pos + 20);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localHeaderOffset = buffer.readUInt32LE(pos + 42);
    const entryName = buffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    if (entryName === targetName && localHeaderOffset + 30 <= len) {
      const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const raw = buffer.subarray(dataStart, Math.min(len, dataStart + compSize));
      if (compression === 0) return raw;
      if (compression === 8) return zlib.inflateRawSync(raw);
      return null;
    }
    pos += 46 + nameLen + extraLen + commentLen;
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
      return NextResponse.json({ error: "File exceeds 12MB limit" }, { status: 413 });
    }
    const name = String(file.name || "document");
    const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
    const buffer = Buffer.from(await file.arrayBuffer());
    let text = "";
    let note = "";

    if (ext === "docx") {
      text = extractDocxText(buffer);
      if (!text) note = "Could not extract text from DOCX file.";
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
