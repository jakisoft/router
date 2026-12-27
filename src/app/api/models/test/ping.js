import { getApiKeys } from "@/lib/localDb";
import { resolveProviderId } from "@/shared/constants/providers.js";
import { unwrapClineEnvelope } from "open-sse/shared/clineEnvelope.js";
import { UPDATER_CONFIG } from "@/shared/constants/config";
import { getConsistentMachineId } from "@/shared/utils/machineId";

const CLI_TOKEN_SALT = "9r-cli-auth";
const SLOW_CLI_PROVIDERS = new Set(["mlai", "ml", "devin-cli", "dv", "devin"]);
const MAX_RESPONSE_TEXT_CHARS = 4000;
const MAX_RAW_RESPONSE_CHARS = 6000;

function resolvePingTimeoutMs(providerId, kind) {
  if (SLOW_CLI_PROVIDERS.has(providerId)) return 90000;
  if (kind && kind !== "llm") return 30000;
  return 45000;
}

function truncateText(value, maxChars) {
  const str = typeof value === "string" ? value : "";
  if (str.length <= maxChars) return str;
  return `${str.slice(0, maxChars)}\n... [truncated ${str.length - maxChars} chars]`;
}

function formatRawResponse(parsed, rawText) {
  if (parsed && typeof parsed === "object") {
    try {
      return truncateText(JSON.stringify(parsed, null, 2), MAX_RAW_RESPONSE_CHARS);
    } catch {
    }
  }
  return truncateText(String(rawText || ""), MAX_RAW_RESPONSE_CHARS);
}

function extractMessageText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") return part.text || part.content || "";
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function parseSseStreamText(rawText) {
  let content = "";
  let reasoning = "";
  let usage = null;
  let finishReason = null;
  let chunkCount = 0;

  for (const line of String(rawText || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      const obj = JSON.parse(payload);
      chunkCount += 1;
      if (obj.usage) usage = obj.usage;
      const choice = obj.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;
      const delta = choice.delta || choice.message || {};
      if (typeof delta.content === "string") content += delta.content;
      const r = delta.reasoning || delta.reasoning_content || delta.thinking || delta.thinking_content;
      if (typeof r === "string") reasoning += r;
    } catch {
    }
  }

  return { content: content.trim(), reasoning: reasoning.trim(), usage, finishReason, chunkCount };
}

function createSilentWavFile() {
  const sampleRate = 16000;
  const channels = 1;
  const bitsPerSample = 16;
  const durationMs = 250;
  const sampleCount = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const dataSize = sampleCount * channels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset, value) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * (bitsPerSample / 8), true);
  view.setUint16(32, channels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  return new Blob([buffer], { type: "audio/wav" });
}

async function getInternalHeaders(connectionId = null) {
  let apiKey = null;
  try {
    const keys = await getApiKeys();
    const activeKeys = keys.filter((k) => k.isActive !== false);
    apiKey = (activeKeys.find((k) => !k.access?.restricted) || activeKeys[0])?.key || null;
  } catch {}

  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
  headers["x-9r-cli-token"] = await getConsistentMachineId(CLI_TOKEN_SALT);
  if (connectionId) headers["x-9r-preferred-connection"] = String(connectionId);
  return headers;
}

export async function pingModelByKind(
  model,
  kind,
  baseUrl = `http://127.0.0.1:${process.env.PORT || UPDATER_CONFIG.appPort}`,
  options = {}
) {
  const safeOptions = options && typeof options === "object" ? options : {};
  const headers = await getInternalHeaders(safeOptions.connectionId || null);
  const start = Date.now();
  const rawPrefix = String(model || "").split("/")[0];
  const providerId = resolveProviderId(rawPrefix) || rawPrefix;
  const timeoutMs = resolvePingTimeoutMs(providerId, kind || "llm");

  if (kind === "embedding") {
    const inputText = typeof safeOptions.prompt === "string" && safeOptions.prompt.trim()
      ? safeOptions.prompt.trim()
      : "test";
    const res = await fetch(`${baseUrl}/api/v1/embeddings`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, input: inputText }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}
    const rawResponse = formatRawResponse(parsed, rawText);

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 500)}` : ""}`, status: res.status, model, kind, rawResponse };
    }
    const embedding = parsed?.data?.[0]?.embedding;
    const hasEmbedding = Array.isArray(parsed?.data) && parsed.data.length > 0 && Array.isArray(embedding);
    if (!hasEmbedding) {
      return { ok: false, latencyMs, status: res.status, error: "Provider returned no embedding data", model, kind, rawResponse };
    }
    return {
      ok: true,
      latencyMs,
      error: null,
      status: res.status,
      model,
      kind,
      responseText: `Embedding vector (${embedding.length} dims)`,
      usage: parsed?.usage || null,
      rawResponse,
    };
  }

  if (kind === "image") {
    const promptText = typeof safeOptions.prompt === "string" && safeOptions.prompt.trim()
      ? safeOptions.prompt.trim()
      : "test";
    const res = await fetch(`${baseUrl}/api/v1/images/generations`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, prompt: promptText }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}
    const rawResponse = formatRawResponse(parsed, rawText);

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 500)}` : ""}`, status: res.status, model, kind, rawResponse };
    }

    const hasImages = Array.isArray(parsed?.data) && parsed.data.length > 0;
    if (!hasImages) {
      return { ok: false, latencyMs, status: res.status, error: "Provider returned no image data for this model", model, kind, rawResponse };
    }
    const firstImg = parsed.data[0] || {};
    const summary = firstImg.url || (firstImg.b64_json ? `Generated ${parsed.data.length} image(s) (base64)` : `Generated ${parsed.data.length} image(s)`);
    return { ok: true, latencyMs, error: null, status: res.status, model, kind, responseText: summary, rawResponse };
  }

  if (kind === "stt") {
    const form = new FormData();
    const sampleAudio = createSilentWavFile();
    form.append("file", sampleAudio, "test.wav");
    form.append("model", model);

    const res = await fetch(`${baseUrl}/api/v1/audio/transcriptions`, {
      method: "POST",
      headers: Object.fromEntries(Object.entries(headers).filter(([key]) => key.toLowerCase() !== "content-type")),
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}
    const rawResponse = formatRawResponse(parsed, rawText);

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 500)}` : ""}`, status: res.status, model, kind, rawResponse };
    }

    const text = typeof parsed?.text === "string" ? parsed.text : "";
    if (!text.trim()) {
      return { ok: false, latencyMs, status: res.status, error: "Provider returned no transcription text for this model", model, kind, rawResponse };
    }
    return { ok: true, latencyMs, error: null, status: res.status, model, kind, responseText: truncateText(text.trim(), MAX_RESPONSE_TEXT_CHARS), rawResponse };
  }

  if (kind === "tts") {
    const inputText = typeof safeOptions.prompt === "string" && safeOptions.prompt.trim()
      ? safeOptions.prompt.trim()
      : "Hello";
    const res = await fetch(`${baseUrl}/api/v1/audio/speech?response_format=json`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, input: inputText }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}
    const rawResponse = formatRawResponse(parsed, rawText);

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 500)}` : ""}`, status: res.status, model, kind, rawResponse };
    }
    const hasAudio = Boolean(parsed?.audio) || (res.headers.get("content-type") || "").startsWith("audio/");
    if (!hasAudio) {
      return { ok: false, latencyMs, status: res.status, error: "Provider returned no audio data", model, kind, rawResponse };
    }
    return {
      ok: true,
      latencyMs,
      error: null,
      status: res.status,
      model,
      kind,
      responseText: `Synthesized audio (${parsed?.format || "mp3"})`,
      rawResponse,
    };
  }

  if (kind === "video") {
    const promptText = typeof safeOptions.prompt === "string" && safeOptions.prompt.trim()
      ? safeOptions.prompt.trim()
      : "A calm ocean wave at sunset";
    const res = await fetch(`${baseUrl}/api/v1/videos/generations`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model, prompt: promptText }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}
    const rawResponse = formatRawResponse(parsed, rawText);

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 500)}` : ""}`, status: res.status, model, kind, rawResponse };
    }
    return {
      ok: true,
      latencyMs,
      error: null,
      status: res.status,
      model,
      kind,
      responseText: parsed?.id || parsed?.request_id || parsed?.video?.url || "Video job accepted",
      rawResponse,
    };
  }

  if (kind === "systemone") {
    const res = await fetch(`${baseUrl}/api/v1/systemone`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        state: typeof safeOptions.prompt === "string" && safeOptions.prompt.trim()
          ? safeOptions.prompt.trim()
          : "Customer: I was charged twice for my order this morning.",
        questions: {
          probe: { type: "noul", instructions: "Is the customer reporting a billing problem?" },
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - start;
    const rawText = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}
    const rawResponse = formatRawResponse(parsed, rawText);

    if (!res.ok) {
      const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
      return { ok: false, latencyMs, error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 500)}` : ""}`, status: res.status, model, kind, rawResponse };
    }

    const hasAnswers = parsed?.answers && typeof parsed.answers === "object" && Object.keys(parsed.answers).length > 0;
    if (!hasAnswers) {
      return { ok: false, latencyMs, status: res.status, error: "Provider returned no answers for this model", model, kind, rawResponse };
    }
    return {
      ok: true,
      latencyMs,
      error: null,
      status: res.status,
      model,
      kind,
      responseText: truncateText(JSON.stringify(parsed.answers, null, 2), MAX_RESPONSE_TEXT_CHARS),
      rawResponse,
    };
  }

  const userPrompt = typeof safeOptions.prompt === "string" && safeOptions.prompt.trim()
    ? safeOptions.prompt.trim()
    : "hi";
  const systemPrompt = typeof safeOptions.systemPrompt === "string" && safeOptions.systemPrompt.trim()
    ? safeOptions.systemPrompt.trim()
    : "";
  const messages = [
    ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
    { role: "user", content: userPrompt },
  ];
  const parsedMaxTokens = Number(safeOptions.maxTokens);
  const maxTokens = Number.isFinite(parsedMaxTokens) && parsedMaxTokens > 0
    ? Math.min(Math.floor(parsedMaxTokens), 65536)
    : 1024;
  const parsedTemp = safeOptions.temperature !== undefined && safeOptions.temperature !== null && safeOptions.temperature !== ""
    ? Number(safeOptions.temperature)
    : null;
  const wantStream = safeOptions.stream === true;
  const extraBody = safeOptions.extraBody && typeof safeOptions.extraBody === "object" && !Array.isArray(safeOptions.extraBody)
    ? safeOptions.extraBody
    : null;

  const requestPayload = {
    ...(extraBody || {}),
    model,
    max_tokens: maxTokens,
    stream: wantStream,
    messages,
    ...(parsedTemp !== null && Number.isFinite(parsedTemp) ? { temperature: parsedTemp } : {}),
  };

  const res = await fetch(`${baseUrl}/api/v1/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(requestPayload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const latencyMs = Date.now() - start;

  const rawText = await res.text().catch(() => "");
  let parsed = null;
  try { parsed = rawText ? JSON.parse(rawText) : null; } catch {}

  if (wantStream && res.ok && !parsed && rawText.includes("data:")) {
    const streamed = parseSseStreamText(rawText);
    const okStream = streamed.chunkCount > 0 && (Boolean(streamed.content) || Boolean(streamed.reasoning));
    return {
      ok: okStream,
      latencyMs,
      error: okStream ? null : "Stream returned no completion content",
      status: res.status,
      model,
      kind: kind || "llm",
      responseText: truncateText(streamed.content, MAX_RESPONSE_TEXT_CHARS),
      ...(streamed.reasoning ? { reasoning: truncateText(streamed.reasoning, MAX_RESPONSE_TEXT_CHARS) } : {}),
      finishReason: streamed.finishReason,
      usage: streamed.usage,
      rawResponse: truncateText(rawText, MAX_RAW_RESPONSE_CHARS),
    };
  }

  parsed = unwrapClineEnvelope(parsed, providerId);
  const rawResponse = formatRawResponse(parsed, rawText);

  if (!res.ok) {
    const detail = parsed?.error?.message || parsed?.msg || parsed?.message || parsed?.error || rawText;
    return {
      ok: false,
      latencyMs,
      error: `HTTP ${res.status}${detail ? `: ${String(detail).slice(0, 500)}` : ""}`,
      status: res.status,
      model,
      kind: kind || "llm",
      rawResponse,
    };
  }

  const providerStatus = parsed?.status;
  const providerMsg = parsed?.msg || parsed?.message;
  const hasProviderErrorStatus = providerStatus !== undefined
    && providerStatus !== null
    && String(providerStatus) !== "200"
    && String(providerStatus) !== "0";
  if (hasProviderErrorStatus && providerMsg) {
    return {
      ok: false,
      latencyMs,
      status: res.status,
      error: `Provider status ${providerStatus}: ${String(providerMsg).slice(0, 500)}`,
      model,
      kind: kind || "llm",
      rawResponse,
    };
  }

  if (parsed?.error) {
    const providerError = parsed?.error?.message || parsed?.error || "Provider returned an error";
    return {
      ok: false,
      latencyMs,
      status: res.status,
      error: String(providerError).slice(0, 500),
      model,
      kind: kind || "llm",
      rawResponse,
    };
  }

  const hasChoices = Array.isArray(parsed?.choices) && parsed.choices.length > 0;
  const firstChoice = parsed?.choices?.[0] || {};
  const contentText = extractMessageText(firstChoice.message?.content ?? firstChoice.text ?? "").trim();
  const reasoningRaw =
    firstChoice.message?.reasoning ||
    firstChoice.message?.reasoning_content ||
    firstChoice.message?.thinking ||
    firstChoice.message?.thinking_content ||
    "";
  const reasoningText = typeof reasoningRaw === "string" ? reasoningRaw.trim() : "";

  if (hasChoices && firstChoice.finish_reason === "length" && !contentText && reasoningText) {
    return {
      ok: true,
      latencyMs,
      error: null,
      status: res.status,
      model,
      kind: kind || "llm",
      note: "reasoning-only response (length-limited)",
      responseText: "",
      reasoning: truncateText(reasoningText, MAX_RESPONSE_TEXT_CHARS),
      finishReason: firstChoice.finish_reason || null,
      usage: parsed?.usage || null,
      rawResponse,
    };
  }

  if (!hasChoices) {
    return {
      ok: false,
      latencyMs,
      status: res.status,
      error: "Provider returned no completion choices for this model",
      model,
      kind: kind || "llm",
      rawResponse,
    };
  }

  return {
    ok: true,
    latencyMs,
    error: null,
    status: res.status,
    model,
    kind: kind || "llm",
    responseText: truncateText(contentText, MAX_RESPONSE_TEXT_CHARS),
    ...(reasoningText ? { reasoning: truncateText(reasoningText, MAX_RESPONSE_TEXT_CHARS) } : {}),
    finishReason: firstChoice.finish_reason || null,
    usage: parsed?.usage || null,
    rawResponse,
  };
}
