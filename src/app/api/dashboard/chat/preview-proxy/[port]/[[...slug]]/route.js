import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";

const SELF_PORTS = new Set([20127, 20128]);
const SKIP_REQ_HEADERS = new Set(["host", "connection", "content-length", "accept-encoding", "cookie"]);
const SKIP_RES_HEADERS = new Set(["content-encoding", "content-length", "transfer-encoding", "connection", "x-frame-options", "content-security-policy", "content-security-policy-report-only"]);

function rewriteHtmlForProxy(html, basePath) {
  const safeBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  let out = String(html || "");
  out = out.replace(
    /(\s(?:src|href|action|poster)\s*=\s*["'])\/(?!\/|api\/dashboard\/chat\/preview-proxy\/)/gi,
    `$1${safeBase}`
  );
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1><base href="${safeBase}">`);
  } else {
    out = `<base href="${safeBase}">${out}`;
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
  const targetUrl = `http://127.0.0.1:${port}/${subPath}${incomingUrl.search || ""}`;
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

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const upstream = await fetch(targetUrl, {
      method,
      headers: fwdHeaders,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual",
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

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
