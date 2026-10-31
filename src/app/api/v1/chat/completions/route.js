import { handleChat } from "@/sse/handlers/chat.js";
import { initTranslators } from "open-sse/translator/index.js";
import { getSettings } from "@/lib/localDb";
import { getAdapter } from "@/lib/db/driver.js";
import { buildCacheKey, cacheableResponse, getCached, putCached } from "@/lib/responseCache.js";
import { isSemanticCacheable, extractPromptText, scopeForKey, findSemanticHit, putSemanticEntry, DEFAULT_SEMANTIC_THRESHOLD } from "@/lib/semanticCache.js";

let initialized = false;

async function ensureInitialized() {
  if (!initialized) {
    await initTranslators();
    initialized = true;
  }
}

export async function OPTIONS() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "*"
    }
  });
}

export async function POST(request) {
  await ensureInitialized();

  let cacheKey = null;
  let cacheCfg = null;
  let semanticBody = null;
  let semanticScope = null;

  try {
    const settings = await getSettings();
    cacheCfg = settings?.responseCache || {};
    if (cacheCfg.enabled) {
      const body = await request.clone().json();
      cacheKey = buildCacheKey(body);
      if (cacheCfg.semantic?.enabled && isSemanticCacheable(body)) {
        semanticBody = body;
        const auth = request.headers.get("authorization") || "";
        semanticScope = scopeForKey(auth.startsWith("Bearer ") ? auth.slice(7) : null);
      }
    }
  } catch {}

  if (cacheKey) {
    try {
      const db = await getAdapter();
      const hit = await getCached(db, cacheKey);
      if (hit) {
        return new Response(JSON.stringify(hit), {
          status: 200,
          headers: { "Content-Type": "application/json", "X-JakyRouter-Cache": "HIT" },
        });
      }
    } catch {}
  }

  if (semanticBody) {
    try {
      const db = await getAdapter();
      const prompt = extractPromptText(semanticBody);
      const hit = prompt ? await findSemanticHit(db, semanticScope, semanticBody.model, prompt, cacheCfg.semantic?.threshold ?? DEFAULT_SEMANTIC_THRESHOLD) : null;
      if (hit) {
        return new Response(JSON.stringify(hit.response), {
          status: 200,
          headers: { "Content-Type": "application/json", "X-JakyRouter-Cache": "SEMANTIC" },
        });
      }
    } catch {}
  }

  const res = await handleChat(request);

  if (!res.ok && res.status >= 500) {
    getAdapter()
      .then(async (db) => {
        const { recordTrustEvent } = await import("@/lib/trustEvents.js");
        recordTrustEvent(db, { kind: "failed-request", level: "warn", subject: "chat", title: `Chat request failed (${res.status})`, detail: "A request through /v1/chat/completions returned a server error." });
      })
      .catch(() => {});
  }

  if (cacheKey && cacheCfg?.enabled && res.ok) {
    try {
      const clone = res.clone();
      const ct = clone.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        clone.json().then(async (data) => {
          if (!cacheableResponse(data)) return;
          const db = await getAdapter();
          await putCached(db, cacheKey, data, cacheCfg.ttlSeconds, cacheCfg.maxEntries);
          if (semanticBody && cacheCfg.semantic?.enabled) {
            const prompt = extractPromptText(semanticBody);
            if (prompt) {
              await putSemanticEntry(db, semanticScope, semanticBody.model, prompt, data, cacheCfg.semantic.ttlSeconds, cacheCfg.semantic.maxEntries);
            }
          }
        }).catch(() => {});
      }
    } catch {}
  }

  return res;
}
