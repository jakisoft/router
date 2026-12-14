import { NextResponse } from "next/server";
import { assertPublicUrlResolved } from "@/shared/utils/ssrfGuard";
import { getProviderConnections, getCombos } from "@/lib/localDb";
import { getUsageStats } from "@/lib/usageDb";
import {
  listWorkspaceFiles,
  readWorkspaceFile,
  writeWorkspaceFile,
  deleteWorkspaceFile,
  sanitizeSessionId,
} from "@/lib/agentWorkspace";

const MAX_FETCH_CHARS = 14000;
const MAX_READ_CHARS = 32000;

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

async function runWebFetch(args) {
  const url = String(args?.url || "").trim();
  if (!url) return { error: "Missing url parameter" };
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { error: "Invalid URL format" };
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return { error: "Only http and https URLs are supported" };
  }
  await assertPublicUrlResolved(url);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; JakyRouterAgent/1.0)",
        Accept: "text/html,application/json,text/plain,*/*",
      },
    });
    const contentType = res.headers.get("content-type") || "";
    const raw = await res.text();
    const text = contentType.includes("html") ? stripHtmlToText(raw) : raw.trim();
    const truncated = text.length > MAX_FETCH_CHARS;
    return {
      url: res.url || url,
      status: res.status,
      contentType,
      truncated,
      content: truncated ? `${text.slice(0, MAX_FETCH_CHARS)}...` : text,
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
  const timeout = setTimeout(() => controller.abort(), 10000);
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
      if (title && href) {
        results.push({ title, url: href, snippet });
      }
    }
    return {
      query,
      count: results.length,
      results,
    };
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
    if (typeof result !== "number" || !Number.isFinite(result)) {
      return { error: "Expression did not evaluate to a finite number" };
    }
    return { expression: expr, result };
  } catch (err) {
    return { error: err?.message || "Invalid expression" };
  }
}

function runCurrentTime() {
  const now = new Date();
  return {
    iso: now.toISOString(),
    utc: now.toUTCString(),
    unixSeconds: Math.floor(now.getTime() / 1000),
  };
}

function runListFiles(sessionId) {
  const files = listWorkspaceFiles(sessionId);
  return { count: files.length, files };
}

function runReadFile(sessionId, args) {
  const filePath = String(args?.path || "").trim();
  if (!filePath) return { error: "Missing path parameter" };
  const entry = readWorkspaceFile(sessionId, filePath);
  if (entry.text === null) {
    return {
      path: entry.path,
      size: entry.size,
      mimeType: entry.mimeType,
      note: "Binary media file; use send_file to attach it to the chat response.",
    };
  }
  const truncated = entry.text.length > MAX_READ_CHARS;
  return {
    path: entry.path,
    size: entry.size,
    truncated,
    content: truncated ? `${entry.text.slice(0, MAX_READ_CHARS)}\n[Truncated]` : entry.text,
  };
}

function runWriteFile(sessionId, args) {
  const filePath = String(args?.path || "").trim();
  const content = String(args?.content ?? "");
  const deliver = args?.deliver !== false;
  if (!filePath) return { error: "Missing path parameter" };
  const saved = writeWorkspaceFile(sessionId, filePath, content);
  return {
    saved: true,
    file: saved,
    deliverArtifact: deliver ? { ...saved, previewText: content.slice(0, 60000) } : null,
  };
}

function runDeleteFile(sessionId, args) {
  const filePath = String(args?.path || "").trim();
  if (!filePath) return { error: "Missing path parameter" };
  return deleteWorkspaceFile(sessionId, filePath);
}

function runSendFile(sessionId, args) {
  const filePath = String(args?.path || "").trim();
  const caption = String(args?.caption || "").trim();
  if (!filePath) return { error: "Missing path parameter" };
  const entry = readWorkspaceFile(sessionId, filePath);
  const artifact = {
    name: entry.name,
    path: entry.path,
    ext: entry.ext,
    size: entry.size,
    kind: entry.kind,
    mimeType: entry.mimeType,
    url: entry.url,
    downloadUrl: entry.downloadUrl,
    caption: caption || null,
    previewText: entry.text ? entry.text.slice(0, 60000) : null,
  };
  return {
    delivered: true,
    file: { name: entry.name, path: entry.path, kind: entry.kind, size: entry.size },
    deliverArtifact: artifact,
  };
}

function runGenerateSvg(sessionId, args) {
  const rawName = String(args?.filename || `graphic_${Date.now()}.svg`).trim();
  const filePath = rawName.toLowerCase().endsWith(".svg") ? rawName : `${rawName}.svg`;
  const svgCode = String(args?.svg || "").trim();
  const caption = String(args?.caption || "").trim();
  if (!svgCode || !svgCode.includes("<svg")) {
    return { error: "Valid <svg>...</svg> markup is required" };
  }
  const safeSvg = svgCode
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*["'][^"']*["']/gi, "");
  const saved = writeWorkspaceFile(sessionId, filePath, safeSvg);
  return {
    created: true,
    file: saved,
    deliverArtifact: {
      ...saved,
      caption: caption || null,
      previewText: safeSvg,
    },
  };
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

export async function POST(request) {
  try {
    const body = await request.json();
    const name = String(body?.name || "").trim();
    const args = body?.arguments && typeof body.arguments === "object" ? body.arguments : {};
    const sessionId = sanitizeSessionId(body?.sessionId);

    let result;
    if (name === "web_search") {
      result = await runWebSearch(args);
    } else if (name === "web_fetch") {
      result = await runWebFetch(args);
    } else if (name === "router_status") {
      result = await runRouterStatus();
    } else if (name === "calculator") {
      result = runCalculator(args);
    } else if (name === "current_time") {
      result = runCurrentTime();
    } else if (name === "list_files") {
      result = runListFiles(sessionId);
    } else if (name === "read_file") {
      result = runReadFile(sessionId, args);
    } else if (name === "write_file") {
      result = runWriteFile(sessionId, args);
    } else if (name === "delete_file") {
      result = runDeleteFile(sessionId, args);
    } else if (name === "send_file") {
      result = runSendFile(sessionId, args);
    } else if (name === "generate_svg") {
      result = runGenerateSvg(sessionId, args);
    } else if (name === "transform_data") {
      result = runTransformData(args);
    } else {
      return NextResponse.json({ error: `Unknown tool: ${name}` }, { status: 400 });
    }

    const artifact = result?.deliverArtifact || null;
    if (result && "deliverArtifact" in result) {
      const { deliverArtifact, ...rest } = result;
      result = rest;
    }

    return NextResponse.json({ ok: !result?.error, name, result, artifact });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Tool execution failed" },
      { status: 500 }
    );
  }
}
