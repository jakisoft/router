import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { getSessionActivePorts } from "@/lib/agentToolExecutor";
import { sanitizeSessionId } from "@/lib/agentWorkspace";

const SELF_PORTS = new Set([20127, 20128]);
const SKIP_REQ_HEADERS = new Set(["host", "connection", "content-length", "accept-encoding", "cookie"]);
const SKIP_RES_HEADERS = new Set([
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
  "link",
  "set-cookie",
  "strict-transport-security",
  "x-frame-options",
  "content-security-policy",
  "content-security-policy-report-only",
  "cross-origin-opener-policy",
  "cross-origin-embedder-policy",
  "cross-origin-resource-policy",
]);

function escapeHtml(text = "") {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildProxyShimScript(basePath) {
  const prefix = basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;
  const serialized = JSON.stringify(prefix);
  return `<script data-jaky-proxy="1">(function(){try{var p=${serialized};window.__JAKY_PROXY_BASE__=p;function rw(u){if(typeof u==="string"&&u.startsWith("/")&&!u.startsWith("//")&&!u.startsWith(p+"/")&&u!==p){return p+u;}return u;}var of=window.fetch;if(typeof of==="function"){window.fetch=function(i,n){if(typeof i==="string"){i=rw(i);}else if(i&&typeof Request!=="undefined"&&i instanceof Request&&i.url){try{var o=new URL(i.url);if(o.origin===location.origin){var nr=rw(o.pathname+o.search);if(nr!==o.pathname+o.search){i=new Request(nr,i);}}}catch(e){}}return of.call(this,i,n);};}var ox=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){if(typeof u==="string"){arguments[1]=rw(u);}return ox.apply(this,arguments);};var op=history.pushState;if(typeof op==="function"){history.pushState=function(s,t,u){if(typeof u==="string"){u=rw(u);}return op.call(this,s,t,u);};}var or=history.replaceState;if(typeof or==="function"){history.replaceState=function(s,t,u){if(typeof u==="string"){u=rw(u);}return or.call(this,s,t,u);};}if(typeof window.EventSource==="function"){var OE=window.EventSource;window.EventSource=function(u,c){return new OE(typeof u==="string"?rw(u):u,c);};window.EventSource.prototype=OE.prototype;}if(typeof window.WebSocket==="function"){var OW=window.WebSocket;window.WebSocket=function(u,pr){var s=String(u||"");var isHmr=(Array.isArray(pr)?pr.indexOf("vite-hmr")>=0:pr==="vite-hmr")||s.indexOf("vite-hmr")>=0||s.indexOf("/_next/webpack-hmr")>=0||(s.indexOf(location.host)>=0&&s.indexOf("token=")>=0);if(isHmr){var noop=function(){};var fake={url:s,readyState:1,bufferedAmount:0,extensions:"",protocol:Array.isArray(pr)?(pr[0]||""):(pr||""),binaryType:"blob",onopen:null,onmessage:null,onerror:null,onclose:null,send:noop,close:noop,addEventListener:noop,removeEventListener:noop,dispatchEvent:function(){return false;}};return fake;}return pr!==undefined?new OW(u,pr):new OW(u);};window.WebSocket.CONNECTING=OW.CONNECTING;window.WebSocket.OPEN=OW.OPEN;window.WebSocket.CLOSING=OW.CLOSING;window.WebSocket.CLOSED=OW.CLOSED;window.WebSocket.prototype=OW.prototype;}}catch(e){}})();</script>`;
}

function rewriteSrcset(srcsetValue, safeBase) {
  return String(srcsetValue || "")
    .split(",")
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return trimmed;
      const parts = trimmed.split(/\s+/);
      if (parts[0] && parts[0].startsWith("/") && !parts[0].startsWith("//") && !parts[0].startsWith(safeBase)) {
        parts[0] = `${safeBase}${parts[0].slice(1)}`;
      }
      return parts.join(" ");
    })
    .join(", ");
}

function rewriteHtmlForProxy(html, basePath) {
  const safeBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  const shim = buildProxyShimScript(basePath);
  let out = String(html || "");
  out = out.replace(
    /(\s(?:src|href|action|poster|data-src)\s*=\s*["'])\/(?!\/|api\/dashboard\/chat\/preview-proxy\/)/gi,
    `$1${safeBase}`
  );
  out = out.replace(
    /(\ssrcset\s*=\s*)(["'])([^"']+)\2/gi,
    (_, attr, quote, val) => `${attr}${quote}${rewriteSrcset(val, safeBase)}${quote}`
  );
  out = out.replace(
    /((?:\\?["']))\/(_next|@vite|@react-refresh|@fs|@id|src|node_modules\/\.vite)\//g,
    `$1${safeBase}$2/`
  );
  out = out.replace(
    /((?:\\?["']))\/@react-refresh(["'\\])/g,
    `$1${safeBase}@react-refresh$2`
  );
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1><base href="${safeBase}">${shim}`);
  } else if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `<base href="${safeBase}">${shim}</head>`);
  } else {
    out = `<base href="${safeBase}">${shim}${out}`;
  }
  return out;
}

function rewriteCssForProxy(css, basePath) {
  const safeBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  return String(css || "")
    .replace(
      /url\(\s*(['"]?)\/(?!\/|api\/dashboard\/chat\/preview-proxy\/)/gi,
      `url($1${safeBase}`
    )
    .replace(
      /(@import\s+['"])\/(?!\/|api\/dashboard\/chat\/preview-proxy\/)/gi,
      `$1${safeBase}`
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
    )
    .replace(
      /(["'])\/(_next|@vite|@fs|@id|node_modules\/\.vite)\//g,
      `$1${safeBase}$2/`
    )
    .replace(
      /(["'])\/@react-refresh(["'])/g,
      `$1${safeBase}@react-refresh$2`
    );
}

function extractRawSubPath(pathname, sessionId, port, slugParts) {
  const patterns = [
    `/api/dashboard/chat/preview-proxy/${encodeURIComponent(sessionId)}/${port}`,
    `/api/dashboard/chat/preview-proxy/${sessionId}/${port}`,
  ];
  for (const prefix of patterns) {
    if (pathname === prefix || pathname === `${prefix}/`) return "";
    if (pathname.startsWith(`${prefix}/`)) {
      return pathname.slice(prefix.length + 1);
    }
  }
  const m = /^\/api\/dashboard\/chat\/preview-proxy\/[^/]+\/\d+\/?(.*)$/.exec(pathname);
  if (m) return m[1] || "";
  return Array.isArray(slugParts) ? slugParts.join("/") : "";
}

function isCacheableAsset(subPath, search, contentType) {
  if (contentType.includes("text/html")) return false;
  if (contentType.includes("application/json")) return false;
  if (subPath.includes("node_modules/.vite/deps/") && search.includes("v=")) return true;
  if (subPath.startsWith("_next/static/") || subPath.startsWith("assets/")) return true;
  if (
    contentType.startsWith("image/") ||
    contentType.startsWith("font/") ||
    contentType.includes("woff") ||
    contentType.includes("ttf") ||
    contentType.includes("otf")
  ) {
    return true;
  }
  return false;
}

function renderBlockedPortHtml({ sessionId, port, activePorts }) {
  const links = activePorts
    .map((p) => `<a href="/api/dashboard/chat/preview-proxy/${encodeURIComponent(sessionId)}/${p}" style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:10px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.35);color:#34d399;font-family:ui-monospace,monospace;font-size:12px;font-weight:600;text-decoration:none">localhost:${p}</a>`)
    .join("");
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0c0e14;color:#e4e4e7;font-family:system-ui,-apple-system,sans-serif;padding:24px">
  <div style="max-width:440px;width:100%;text-align:center;border:1px solid rgba(255,255,255,0.1);background:#141720;border-radius:18px;padding:24px">
    <div style="display:inline-flex;padding:4px 10px;border-radius:999px;background:rgba(244,63,94,0.14);border:1px solid rgba(244,63,94,0.35);color:#fb7185;font-family:ui-monospace,monospace;font-size:11px;font-weight:700;margin-bottom:12px">WORKSPACE ISOLATION</div>
    <h3 style="margin:0 0 8px;font-size:15px;color:#f4f4f5">Port ${port} is not active in this session</h3>
    <p style="margin:0;font-size:12px;color:#a1a1aa;line-height:1.6">Live Preview only connects to servers started inside this workspace session. External host ports are blocked for security.</p>
    ${activePorts.length > 0 ? `<div style="margin-top:16px"><p style="margin:0 0 8px;font-size:11px;color:#71717a">Active session ports:</p><div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center">${links}</div></div>` : `<p style="margin:14px 0 0;font-size:11.5px;color:#71717a">Start a server in Console or ask the agent to launch one, then reload.</p>`}
  </div>
</body>
</html>`;
}

function renderApiInspectorHtml({ port, subPath, search, status, statusText, contentType, bodyText, proxyBase }) {
  let formatted = bodyText;
  let isJson = false;
  try {
    const parsed = JSON.parse(bodyText);
    formatted = JSON.stringify(parsed, null, 2);
    isJson = true;
  } catch {}
  const displayPath = `/${subPath}${search || ""}`;
  const statusColor = status >= 200 && status < 300 ? "#10b981" : status >= 400 && status < 500 ? "#f59e0b" : "#f43f5e";
  const rawHref = `${proxyBase}${subPath ? `/${subPath}` : ""}${search ? `${search}&raw=1` : "?raw=1"}`;
  const quickPaths = ["/", "/health", "/api/users", "/api/products"];
  const quickButtons = quickPaths
    .map((qp) => {
      const target = qp === "/" ? proxyBase : `${proxyBase}${qp}`;
      const active = displayPath === qp;
      return `<a href="${escapeHtml(target)}" style="padding:5px 10px;border-radius:8px;font-family:ui-monospace,monospace;font-size:11px;text-decoration:none;border:1px solid ${active ? "rgba(229,106,74,0.5)" : "rgba(255,255,255,0.1)"};background:${active ? "rgba(229,106,74,0.16)" : "rgba(255,255,255,0.04)"};color:${active ? "#f4886c" : "#a1a1aa"}">${escapeHtml(qp)}</a>`;
    })
    .join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>localhost:${port}${escapeHtml(displayPath)}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:#0c0e14;color:#e4e4e7;font-family:system-ui,-apple-system,sans-serif;padding:16px}
  .wrap{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
  .card{background:rgba(24,27,36,0.88);border:1px solid rgba(255,255,255,0.09);border-radius:16px;overflow:hidden}
  .top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,0.08)}
  .badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-family:ui-monospace,monospace;font-size:11px;font-weight:700;background:rgba(255,255,255,0.06);color:${statusColor};border:1px solid ${statusColor}44}
  .path{font-family:ui-monospace,monospace;font-size:12px;color:#f4f4f5;word-break:break-all}
  .bar{display:flex;gap:8px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.06);align-items:center;flex-wrap:wrap}
  .bar input{flex:1;min-width:140px;height:32px;padding:0 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:rgba(0,0,0,0.35);color:#f4f4f5;font-family:ui-monospace,monospace;font-size:12px;outline:none}
  .bar button{height:32px;padding:0 14px;border-radius:10px;border:0;background:#e56a4a;color:#fff;font-size:12px;font-weight:600;cursor:pointer}
  .quick{display:flex;flex-wrap:wrap;gap:6px;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,0.06)}
  pre{margin:0;padding:16px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;line-height:1.6;overflow:auto;color:${isJson ? "#a5f3fc" : "#e4e4e7"};white-space:pre-wrap;word-break:break-word}
  .meta{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 16px;font-size:11px;color:#71717a;border-top:1px solid rgba(255,255,255,0.06)}
  .meta a{color:#a1a1aa;text-decoration:none}
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="top">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap">
          <span class="badge">${status} ${escapeHtml(statusText || "")}</span>
          <span class="path">GET http://localhost:${port}${escapeHtml(displayPath)}</span>
        </div>
        <span style="font-family:ui-monospace,monospace;font-size:11px;color:#71717a">${escapeHtml(contentType || "response")}</span>
      </div>
      <form class="bar" onsubmit="event.preventDefault();var v=this.p.value.trim()||'/';if(!v.startsWith('/'))v='/'+v;location.href=${JSON.stringify(proxyBase)}+(v==='/'?'':v);">
        <input name="p" value="${escapeHtml(displayPath)}" placeholder="/health or /api/..." />
        <button type="submit">Send</button>
      </form>
      <div class="quick">${quickButtons}</div>
      <pre>${escapeHtml(formatted || "(empty response body)")}</pre>
      <div class="meta">
        <span>Session live API response from localhost:${port}</span>
        <a href="${escapeHtml(rawHref)}">Raw</a>
      </div>
    </div>
  </div>
</body>
</html>`;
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
  const sessionId = sanitizeSessionId(params?.sessionId);
  const port = Number.parseInt(String(params?.port || ""), 10);
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || SELF_PORTS.has(port)) {
    return NextResponse.json({ error: "Invalid preview port (use 1024-65535)" }, { status: 400 });
  }

  const activePorts = getSessionActivePorts(sessionId);
  if (!activePorts.includes(port)) {
    const acceptHeader = (request.headers.get("accept") || "").toLowerCase();
    const secFetchDest = (request.headers.get("sec-fetch-dest") || "").toLowerCase();
    if (secFetchDest === "iframe" || secFetchDest === "document" || acceptHeader.includes("text/html")) {
      return new NextResponse(renderBlockedPortHtml({ sessionId, port, activePorts }), {
        status: 403,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    return NextResponse.json(
      { error: `Port ${port} is not owned by an active process in session ${sessionId}`, activePorts },
      { status: 403 }
    );
  }

  const incomingUrl = new URL(request.url);
  const slugParts = Array.isArray(params?.slug) ? params.slug : [];
  const subPath = extractRawSubPath(incomingUrl.pathname, sessionId, port, slugParts);
  const proxyBase = `/api/dashboard/chat/preview-proxy/${encodeURIComponent(sessionId)}/${port}`;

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

    const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
    const resHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (SKIP_RES_HEADERS.has(lower)) return;
      if (lower === "location") {
        if (value.startsWith("/")) {
          resHeaders.set("location", value === "/" ? proxyBase : `${proxyBase}${value}`);
        } else if (value.startsWith(`http://127.0.0.1:${port}`) || value.startsWith(`http://localhost:${port}`)) {
          const rest = value.replace(/^https?:\/\/(127\.0\.0\.1|localhost):\d+/i, "");
          resHeaders.set("location", !rest || rest === "/" ? proxyBase : `${proxyBase}${rest}`);
        } else {
          resHeaders.set("location", value);
        }
        return;
      }
      resHeaders.set(key, value);
    });

    const cacheable = isCacheableAsset(subPath, incomingUrl.search || "", contentType);
    resHeaders.set("Cache-Control", cacheable ? "private, max-age=120" : "no-store");

    const secFetchDest = (request.headers.get("sec-fetch-dest") || "").toLowerCase();
    const acceptHeader = (request.headers.get("accept") || "").toLowerCase();
    const isDirectDocumentView =
      method.toUpperCase() === "GET" &&
      incomingUrl.searchParams.get("raw") !== "1" &&
      (secFetchDest === "iframe" || secFetchDest === "document" || acceptHeader.includes("text/html"));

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
    if (isDirectDocumentView && (contentType.includes("application/json") || contentType.includes("text/plain"))) {
      const bodyText = await upstream.text();
      const inspectorHtml = renderApiInspectorHtml({
        port,
        subPath,
        search: incomingUrl.search || "",
        status: upstream.status,
        statusText: upstream.statusText,
        contentType,
        bodyText,
        proxyBase,
      });
      return new NextResponse(inspectorHtml, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    const buf = await upstream.arrayBuffer();
    return new NextResponse(buf, { status: upstream.status, headers: resHeaders });
  } catch {
    const html = `<!doctype html><html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0c0e14;color:#e4e4e7;font-family:system-ui,sans-serif;padding:24px"><div style="max-width:420px;text-align:center;border:1px solid #27272a;background:#141720;border-radius:16px;padding:24px"><h3 style="margin:0 0 8px;font-size:15px">No web server responding on port ${port}</h3><p style="margin:0;font-size:12px;color:#a1a1aa;line-height:1.6">Start a dev server in Console or ask the agent to run one, then click Reload.</p></div></body></html>`;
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
