import { NextResponse } from "next/server";

const FAVICON_CACHE = globalThis.__9r_favicon_cache || (globalThis.__9r_favicon_cache = new Map());
const CACHE_TTL_MS = 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_SIZE = 200;

function isPrivateHostname(host) {
  const h = String(host || "").toLowerCase();
  if (!h || h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".local")) return true;
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
}

function pruneCache() {
  if (FAVICON_CACHE.size <= MAX_CACHE_SIZE) return;
  const firstKey = FAVICON_CACHE.keys().next().value;
  if (firstKey) FAVICON_CACHE.delete(firstKey);
}

async function fetchImage(targetUrl) {
  const res = await fetch(targetUrl, {
    redirect: "follow",
    signal: AbortSignal.timeout(4500),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; JakyRouter/1.0)" },
  });
  if (!res.ok) return null;
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("image") && !contentType.includes("icon") && !contentType.includes("svg")) {
    return null;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 32 || buf.length > 512 * 1024) return null;
  return { buf, contentType: contentType.split(";")[0] || "image/x-icon" };
}

async function discoverIconFromHtml(origin) {
  try {
    const res = await fetch(origin, {
      redirect: "follow",
      signal: AbortSignal.timeout(4500),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; JakyRouter/1.0)" },
    });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 64 * 1024);
    const linkMatches = html.match(/<link\b[^>]*>/gi) || [];
    for (const tag of linkMatches) {
      if (!/rel=["'][^"']*icon[^"']*["']/i.test(tag)) continue;
      const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
      if (!hrefMatch?.[1]) continue;
      try {
        const iconUrl = new URL(hrefMatch[1], origin).toString();
        const img = await fetchImage(iconUrl);
        if (img) return img;
      } catch {}
    }
  } catch {}
  return null;
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const raw = searchParams.get("url") || "";
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      return new NextResponse(null, { status: 404 });
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return new NextResponse(null, { status: 404 });
    }
    if (isPrivateHostname(parsed.hostname)) {
      return new NextResponse(null, { status: 404 });
    }

    const origin = parsed.origin;
    const cached = FAVICON_CACHE.get(origin);
    if (cached && cached.expiresAt > Date.now()) {
      if (!cached.img) return new NextResponse(null, { status: 404 });
      return new NextResponse(cached.img.buf, {
        status: 200,
        headers: {
          "Content-Type": cached.img.contentType,
          "Cache-Control": "public, max-age=86400",
        },
      });
    }

    let img = await fetchImage(`${origin}/favicon.ico`).catch(() => null);
    if (!img) {
      img = await discoverIconFromHtml(origin);
    }

    pruneCache();
    FAVICON_CACHE.set(origin, {
      img,
      expiresAt: Date.now() + (img ? CACHE_TTL_MS : NEGATIVE_TTL_MS),
    });

    if (!img) {
      return new NextResponse(null, { status: 404 });
    }

    return new NextResponse(img.buf, {
      status: 200,
      headers: {
        "Content-Type": img.contentType,
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
