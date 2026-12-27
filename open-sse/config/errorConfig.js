export const ERROR_TYPES = {
  400: { type: "invalid_request_error", code: "bad_request" },
  401: { type: "authentication_error", code: "invalid_api_key" },
  402: { type: "billing_error", code: "payment_required" },
  403: { type: "permission_error", code: "insufficient_quota" },
  404: { type: "invalid_request_error", code: "model_not_found" },
  406: { type: "invalid_request_error", code: "model_not_supported" },
  429: { type: "rate_limit_error", code: "rate_limit_exceeded" },
  500: { type: "server_error", code: "internal_server_error" },
  502: { type: "server_error", code: "bad_gateway" },
  503: { type: "server_error", code: "service_unavailable" },
  504: { type: "server_error", code: "gateway_timeout" }
};

export const DEFAULT_ERROR_MESSAGES = {
  400: "Bad request",
  401: "Invalid API key provided",
  402: "Payment required",
  403: "You exceeded your current quota",
  404: "Model not found",
  406: "Model not supported",
  429: "Rate limit exceeded",
  500: "Internal server error",
  502: "Bad gateway - upstream provider error",
  503: "Service temporarily unavailable",
  504: "Gateway timeout"
};

export const BACKOFF_CONFIG = {
  base: 2000,
  max: 5 * 60 * 1000,
  maxLevel: 15
};

export const TRANSIENT_COOLDOWN_MS = 30 * 1000;

export const MAX_RATE_LIMIT_COOLDOWN_MS = 30 * 60 * 1000;

const COOLDOWN = {
  long: 2 * 60 * 1000,
  short: 5 * 1000,
};

export const ERROR_RULES = [
  { provider: "codex", text: "model is not supported when using codex with a chatgpt account", cooldownMs: MAX_RATE_LIMIT_COOLDOWN_MS },
  { provider: "codebuddy-intl", text: "request illegal", backoff: true },
  { provider: "codebuddy-intl", text: "conversation id missing", backoff: true },
  { provider: "nvidia", text: "degraded", cooldownMs: 15 * 60 * 1000, modelScoped: true },
  { text: "no credentials", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "invalid_api_key", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "invalid api key", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "api key invalid", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "api key expired", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "key has been revoked", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "account suspended", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "account disabled", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "daily_limit_reached", cooldownMs: 15 * 60 * 1000, accountScoped: true },
  { text: "daily free usage limit reached", cooldownMs: 15 * 60 * 1000, accountScoped: true },
  { text: "daily limit reached", cooldownMs: 15 * 60 * 1000, accountScoped: true },
  { text: "usage limit reached", cooldownMs: 15 * 60 * 1000, accountScoped: true },
  { text: "insufficient_quota", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "insufficient balance", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "balance is not enough", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "quota is not enough", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "exceeded your current quota", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "insufficient credit", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "credit balance is too low", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "out of credits", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "no credits", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "billing", cooldownMs: COOLDOWN.long, accountScoped: true },
  { text: "request not allowed", cooldownMs: COOLDOWN.short },
  { text: "improperly formed request", cooldownMs: COOLDOWN.long },
  { text: "rate_limit_exceeded", backoff: true },
  { text: "rate limit", backoff: true },
  { text: "too many requests", backoff: true },
  { text: "too many concurrent", backoff: true },
  { text: "quota exceeded", backoff: true },
  { text: "limit exceeded", backoff: true },
  { text: "capacity", backoff: true },
  { text: "overloaded", backoff: true },
  { status: 401, cooldownMs: COOLDOWN.long, accountScoped: true },
  { status: 402, cooldownMs: COOLDOWN.long, accountScoped: true },
  { status: 403, cooldownMs: COOLDOWN.long, accountScoped: true },
  { status: 404, cooldownMs: COOLDOWN.long },
  { status: 429, backoff: true },
];

export const COOLDOWN_MS = {
  unauthorized: COOLDOWN.long,
  paymentRequired: COOLDOWN.long,
  notFound: COOLDOWN.long,
  transient: TRANSIENT_COOLDOWN_MS,
  requestNotAllowed: COOLDOWN.short,
};
