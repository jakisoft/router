import { NextResponse } from "next/server";
import { assertPublicUrlResolved } from "@/shared/utils/ssrfGuard";
import { getProviderConnections, getCombos } from "@/lib/localDb";
import { getUsageStats } from "@/lib/usageDb";

const MAX_FETCH_CHARS = 12000;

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
  if (expr.length > 200) return { error: "Expression too long" };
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

export async function POST(request) {
  try {
    const body = await request.json();
    const name = String(body?.name || "").trim();
    const args = body?.arguments && typeof body.arguments === "object" ? body.arguments : {};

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
    } else {
      return NextResponse.json({ error: `Unknown tool: ${name}` }, { status: 400 });
    }

    return NextResponse.json({ ok: !result?.error, name, result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Tool execution failed" },
      { status: 500 }
    );
  }
}
