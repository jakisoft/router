import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";

const SELF_PORTS = new Set([20127, 20128]);
const SKIP_REQ_HEADERS = new Set(["host", "connection", "content-length", "accept-encoding", "cookie"]);
const SKIP_RES_HEADERS = new Set(["content-encoding", "content-length", "transfer-encoding", "connection", "x-frame-options", "content-security-policy", "content-security-policy-report-only"]);

function buildProxyShimScript(basePath) {
  const prefix = basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;
  const serialized = JSON.stringify(prefix);
  return `<script>(function(){var p=${serialized};function rw(u){if(typeof u==="string"&&u.startsWith("/")&&!u.startsWith("//")&&!u.startsWith(p+"/")&&u!==p){return p+u;}return u;}var of=window.fetch;if(typeof of==="function"){window.fetch=function(i,n){if(typeof i==="string"){i=rw(i);}else if(i&&typeof Request!=="undefined"&&i instanceof Request&&i.url){try{var o=new URL(i.url);if(o.origin===location.origin){var nr=rw(o.pathname+o.search);if(nr!==o.pathname+o.search){i=new Request(nr,i);}}}catch(e){}}return of.call(this,i,n);};}var ox=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){if(typeof u==="string"){arguments[1]=rw(u);}return ox.apply(this,arguments);};})();</script>`;
}

function rewriteHtmlForProxy(html, basePath) {
  const safeBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  const shim = buildProxyShimScript(basePath);
  let out = String(html || "");
  out = out.replace(
    /(\s(?:src|href|action|poster)\s*=\s*["'])\/(?!\/|api\/dashboard\/chat\/preview-proxy\/)/gi,
    `$1${safeBase}`
  );
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1><base href="${safeBase}">${shim}`);
  } else {
    out = `<base href="${safeBase}">${shim}${out}`;
  }
  return out;
}

function rewriteCssForProxy(css, basePath) {
  const safeBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  return String(css || "").replace(
    /url\(\s*(['"]?)\/(?!\/|api\/dashboard\/chat\/preview-proxy\/)/gi,
    `url($1${safeBase}`
  );
}

function rewriteJsForProxy(js, basePath) {
  const safeBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  return String(js || "")
    .replace(
      /((?:from|import)\s*["'])\/(?!\/|api\/dashboard\/chat\/preview-proxy\/)/g,
      `$1${safeBase}`
    )
    .replace(
      /(import\(\s*["'])\/(?!\/|api\/dashboard\/chat\/preview-proxy\/)/g,
      `$1${safeBase}`
    );
}

async function fetchUpstreamWithFallback(port, subPath, search, init) {
  const hosts = ["127.0.0.1", "[::1]"];
  let lastErr = null;
  for (const host of hosts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const targetUrl = `http://${host}:${port}/${subPath}${search || ""}`;
      return await fetch(targetUrl, { ...init, signal: controller.signal });
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error("Upstream unreachable");
}

async function handleProxy(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const port = Number.parseInt(String(params?.port || ""), 10);
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || SELF_PORTS.has(port)) {
    return NextResponse.json({ error: "Invalid preview port (use 1024-65535)" }, { status: 400 });
  }

  const slugParts = Array.isArray(params?.slug) ? params.slug : [];
  const subPath = slugParts.map((s) => encodeURIComponent(s)).join("/");
  const incomingUrl = new URL(request.url);
  const proxyBase = `/api/dashboard/chat/preview-proxy/${port}`;

  const fwdHeaders = new Headers();
  request.headers.forEach((value, key) => {
    if (!SKIP_REQ_HEADERS.has(key.toLowerCase())) {
      fwdHeaders.set(key, value);
    }
  });
  fwdHeaders.set("host", `127.0.0.1:${port}`);

  const method = request.method || "GET";
  const hasBody = !["GET", "HEAD"].includes(method.toUpperCase());
  const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const upstream = await fetchUpstreamWithFallback(port, subPath, incomingUrl.search || "", {
      method,
      headers: fwdHeaders,
      body: bodyBuffer,
      redirect: "manual",
    });

    const resHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (SKIP_RES_HEADERS.has(lower)) return;
      if (lower === "location") {
        if (value.startsWith("/")) {
          resHeaders.set("location", `${proxyBase}${value}`);
        } else if (value.startsWith(`http://127.0.0.1:${port}`) || value.startsWith(`http://localhost:${port}`)) {
          const rest = value.replace(/^https?:\/\/(127\.0\.0\.1|localhost):\d+/i, "");
          resHeaders.set("location", `${proxyBase}${rest || "/"}`);
        } else {
          resHeaders.set("location", value);
        }
        return;
      }
      resHeaders.set(key, value);
    });
    resHeaders.set("Cache-Control", "no-store");

    const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("text/html")) {
      const html = await upstream.text();
      return new NextResponse(rewriteHtmlForProxy(html, proxyBase), {
        status: upstream.status,
        headers: resHeaders,
      });
    }
    if (contentType.includes("text/css")) {
      const css = await upstream.text();
      return new NextResponse(rewriteCssForProxy(css, proxyBase), {
        status: upstream.status,
        headers: resHeaders,
      });
    }
    if (contentType.includes("javascript") || contentType.includes("ecmascript")) {
      const js = await upstream.text();
      return new NextResponse(rewriteJsForProxy(js, proxyBase), {
        status: upstream.status,
        headers: resHeaders,
      });
    }

    const buf = await upstream.arrayBuffer();
    return new NextResponse(buf, { status: upstream.status, headers: resHeaders });
  } catch (err) {
    const html = `<!doctype html><html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0c0c0e;color:#e4e4e7;font-family:system-ui,sans-serif;padding:24px"><div style="max-width:420px;text-align:center;border:1px solid #27272a;background:#141418;border-radius:16px;padding:24px"><h3 style="margin:0 0 8px;font-size:15px">No web server responding on port ${port}</h3><p style="margin:0;font-size:12px;color:#a1a1aa;line-height:1.6">Start a dev server in Console or ask the agent to run one (e.g. <code>npm run dev</code> or <code>python3 -m http.server ${port}</code>), then click Reload.</p></div></body></html>`;
    return new NextResponse(html, {
      status: 502,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}

export async function GET(request, context) {
  return handleProxy(request, context);
}

export async function POST(request, context) {
  return handleProxy(request, context);
}

export async function PUT(request, context) {
  return handleProxy(request, context);
}

export async function PATCH(request, context) {
  return handleProxy(request, context);
}

export async function DELETE(request, context) {
  return handleProxy(request, context);
}

export async function HEAD(request, context) {
  return handleProxy(request, context);
}
