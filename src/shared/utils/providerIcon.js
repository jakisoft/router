const ICON_ALIASES = {
  "perplexity-agent": "perplexity",
  "gitlab-duo": "gitlab",
  "vercel-ai-gateway": "vercel",
  "ollama-search": "ollama",
  "minimax-code": "minimax",
  "minimax-code-global": "minimax",
  "opencode-zen": "opencode",
  "deepseek-web": "deepseek",
  "muse-web": "muse",
  "gemini-web": "gemini",
  "chatgpt-web": "openai",
};

export const CUSTOM_PROVIDER_FALLBACK_ICON = "/providers/openai.png";

const failedIds = new Set();

function normalizeId(providerId) {
  if (!providerId || typeof providerId !== "string") return "";
  return providerId.trim().toLowerCase();
}

export function resolveProviderIconId(providerId) {
  const id = normalizeId(providerId);
  if (!id) return "";
  if (failedIds.has(id)) return "";
  const aliased = ICON_ALIASES[id] || id;
  if (failedIds.has(aliased)) return "";
  return aliased;
}

export function getCustomProviderFaviconSrc(baseUrl) {
  if (!baseUrl || typeof baseUrl !== "string") return CUSTOM_PROVIDER_FALLBACK_ICON;
  try {
    const parsed = new URL(baseUrl.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return `/api/providers/favicon?url=${encodeURIComponent(parsed.origin)}`;
    }
  } catch {}
  return CUSTOM_PROVIDER_FALLBACK_ICON;
}

export function getProviderIconSrc(providerId, baseUrl = null) {
  if (baseUrl) return getCustomProviderFaviconSrc(baseUrl);
  const id = resolveProviderIconId(providerId);
  if (!id) return null;
  if (id.startsWith("openai-compatible-") || id.startsWith("anthropic-compatible-")) {
    return CUSTOM_PROVIDER_FALLBACK_ICON;
  }
  return `/providers/${id}.png`;
}

export function markProviderIconMissing(providerId) {
  const id = normalizeId(providerId);
  if (id) failedIds.add(id);
  const aliased = ICON_ALIASES[id];
  if (aliased) failedIds.add(aliased);
}
