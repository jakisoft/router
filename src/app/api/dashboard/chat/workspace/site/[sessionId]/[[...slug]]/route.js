import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { getSessionActivePorts } from "@/lib/agentToolExecutor";
import { getSessionDir, readWorkspaceFile, sanitizeSessionId } from "@/lib/agentWorkspace";

function encodeRelPath(relPath) {
  return String(relPath || "")
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
}

function buildSiteBase(sessionId, dirRel) {
  const cleanDir = encodeRelPath(dirRel);
  const root = `/api/dashboard/chat/workspace/site/${encodeURIComponent(sessionId)}`;
  return cleanDir ? `${root}/${cleanDir}/` : `${root}/`;
}

function findNearestSiteDir(sessionId, relPath) {
  const { dir: wsDir } = getSessionDir(sessionId);
  const parts = String(relPath || "").split("/").filter(Boolean);
  parts.pop();
  for (let i = parts.length; i >= 0; i--) {
    const candidateRel = parts.slice(0, i).join("/");
    const candidateAbs = candidateRel ? path.join(wsDir, candidateRel) : wsDir;
    if (fs.existsSync(path.join(candidateAbs, "index.html")) || fs.existsSync(path.join(candidateAbs, "index.htm"))) {
      return candidateRel;
    }
  }
  return parts.join("/");
}

function findBuiltHtmlSibling(sessionId, relPath) {
  const { dir: wsDir } = getSessionDir(sessionId);
  const parts = String(relPath || "").split("/").filter(Boolean);
  parts.pop();
  const baseRel = parts.join("/");
  const candidates = ["dist/index.html", "build/index.html", "out/index.html"];
  for (const sub of candidates) {
    const targetRel = baseRel ? `${baseRel}/${sub}` : sub;
    const targetAbs = path.join(wsDir, targetRel);
    if (fs.existsSync(targetAbs) && fs.statSync(targetAbs).isFile()) {
      return targetRel;
    }
  }
  return "";
}

function isUnbuiltSourceHtml(html) {
  return /<script[^>]+src\s*=\s*["'](?:\.?\/)?src\/[^"']+\.(?:tsx|ts|jsx)(?:\?[^"']*)?["']/i.test(String(html || ""));
}

function buildSiteShimScript(siteBase) {
  const prefix = siteBase.endsWith("/") ? siteBase.slice(0, -1) : siteBase;
  const serialized = JSON.stringify(prefix);
  return `<script data-jaky-site="1">(function(){try{var p=${serialized};function rw(u){if(typeof u==="string"&&u.startsWith("/")&&!u.startsWith("//")&&!u.startsWith(p+"/")&&u!==p){return p+u;}return u;}var of=window.fetch;if(typeof of==="function"){window.fetch=function(i,n){if(typeof i==="string"){i=rw(i);}return of.call(this,i,n);};}var ox=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){if(typeof u==="string"){arguments[1]=rw(u);}return ox.apply(this,arguments);};}catch(e){}})();</script>`;
}

function rewriteSrcset(srcsetValue, siteBase) {
  return String(srcsetValue || "")
    .split(",")
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return trimmed;
      const parts = trimmed.split(/\s+/);
      if (parts[0] && parts[0].startsWith("/") && !parts[0].startsWith("//") && !parts[0].startsWith(siteBase)) {
        parts[0] = `${siteBase}${parts[0].slice(1)}`;
      }
      return parts.join(" ");
    })
    .join(", ");
}

function rewriteSiteHtml(html, siteBase) {
  const shim = buildSiteShimScript(siteBase);
  let out = String(html || "");
  out = out.replace(
    /(\s(?:src|href|action|poster|data-src)\s*=\s*["'])\/(?!\/|api\/dashboard\/chat\/workspace\/site\/)/gi,
    `$1${siteBase}`
  );
  out = out.replace(
    /(\ssrcset\s*=\s*)(["'])([^"']+)\2/gi,
    (_, attr, quote, val) => `${attr}${quote}${rewriteSrcset(val, siteBase)}${quote}`
  );
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head([^>]*)>/i, `<head$1><base href="${siteBase}">${shim}`);
  } else if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `<base href="${siteBase}">${shim}</head>`);
  } else {
    out = `<base href="${siteBase}">${shim}${out}`;
  }
  return out;
}

function rewriteSiteCss(css, siteBase) {
  return String(css || "")
    .replace(/url\(\s*(['"]?)\/(?!\/|api\/dashboard\/chat\/workspace\/site\/)/gi, `url($1${siteBase}`)
    .replace(/(@import\s+['"])\/(?!\/|api\/dashboard\/chat\/workspace\/site\/)/gi, `$1${siteBase}`);
}

function rewriteSiteJs(js, siteBase) {
  return String(js || "")
    .replace(/((?:from|import)\s*["'])\/(?!\/|api\/dashboard\/chat\/workspace\/site\/)/g, `$1${siteBase}`)
    .replace(/(import\(\s*["'])\/(?!\/|api\/dashboard\/chat\/workspace\/site\/)/g, `$1${siteBase}`);
}

function renderSourceHtmlNotice(relPath, activePorts, sessionId) {
  const links = activePorts
    .map((p) => `<a href="/api/dashboard/chat/preview-proxy/${encodeURIComponent(sessionId)}/${p}" style="display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:10px;background:#e56a4a;color:#fff;font-family:ui-monospace,monospace;font-size:12px;font-weight:600;text-decoration:none">Open Live Server :${p}</a>`)
    .join("");
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0c0e14;color:#e4e4e7;font-family:system-ui,-apple-system,sans-serif;padding:24px">
  <div style="max-width:440px;width:100%;text-align:center;border:1px solid rgba(255,255,255,0.1);background:#141720;border-radius:18px;padding:24px">
    <h3 style="margin:0 0 8px;font-size:15px;color:#f4f4f5">Source HTML requires Vite/bundler</h3>
    <p style="margin:0;font-size:12px;color:#a1a1aa;line-height:1.6"><code style="color:#f4886c">${relPath}</code> loads TypeScript/JSX source modules directly. Run a dev server or <code style="color:#e4e4e7">npm run build</code> to preview it.</p>
    ${links ? `<div style="margin-top:16px;display:flex;flex-wrap:wrap;gap:8px;justify-content:center">${links}</div>` : ""}
  </div>
</body>
</html>`;
}

export async function GET(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const sessionId = sanitizeSessionId(params?.sessionId);
  const slugParts = Array.isArray(params?.slug) ? params.slug : [];
  let relPath = slugParts.length > 0 ? slugParts.join("/") : "index.html";

  try {
    const { dir: wsDir } = getSessionDir(sessionId);
    const maybeDir = path.join(wsDir, relPath);
    if (fs.existsSync(maybeDir) && fs.statSync(maybeDir).isDirectory()) {
      relPath = `${relPath.replace(/\/+$/, "")}/index.html`;
    }
  } catch {}

  try {
    const entry = readWorkspaceFile(sessionId, relPath);
    const ext = String(entry.ext || "").toLowerCase();

    if (ext === "html" || ext === "htm") {
      const rawHtml = entry.buffer.toString("utf8");
      if (isUnbuiltSourceHtml(rawHtml)) {
        const builtRel = findBuiltHtmlSibling(sessionId, entry.path);
        if (builtRel) {
          const target = `/api/dashboard/chat/workspace/site/${encodeURIComponent(sessionId)}/${encodeRelPath(builtRel)}`;
          return NextResponse.redirect(new URL(target, request.url), 302);
        }
        const activePorts = getSessionActivePorts(sessionId);
        if (activePorts.length > 0) {
          const target = `/api/dashboard/chat/preview-proxy/${encodeURIComponent(sessionId)}/${activePorts[0]}`;
          return NextResponse.redirect(new URL(target, request.url), 302);
        }
        return new NextResponse(renderSourceHtmlNotice(entry.path, activePorts, sessionId), {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
      const dirParts = entry.path.split("/");
      dirParts.pop();
      const siteBase = buildSiteBase(sessionId, dirParts.join("/"));
      const rewritten = rewriteSiteHtml(rawHtml, siteBase);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (ext === "css") {
      const siteDir = findNearestSiteDir(sessionId, entry.path);
      const siteBase = buildSiteBase(sessionId, siteDir);
      const rewritten = rewriteSiteCss(entry.buffer.toString("utf8"), siteBase);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "text/css; charset=utf-8",
          "Cache-Control": "private, max-age=60",
        },
      });
    }

    if (ext === "js" || ext === "mjs") {
      const siteDir = findNearestSiteDir(sessionId, entry.path);
      const siteBase = buildSiteBase(sessionId, siteDir);
      const rewritten = rewriteSiteJs(entry.buffer.toString("utf8"), siteBase);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "private, max-age=60",
        },
      });
    }

    return new NextResponse(entry.buffer, {
      status: 200,
      headers: {
        "Content-Type": entry.mimeType,
        "Content-Length": String(entry.buffer.length),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Workspace file not found" }, { status: 404 });
  }
}
