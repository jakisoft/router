export {
  PROVIDER_MODELS,
  getProviderModels,
  getDefaultModel,
  isValidModel as isValidModelCore,
  findModelName,
  getModelTargetFormat,
  getModelStrip,
  PROVIDER_ID_TO_ALIAS,
  getModelsByProviderId,
  getModelUpstreamId,
  getModelQuotaFamily
} from "open-sse/config/providerModels.js";

import { AI_PROVIDERS, isOpenAICompatibleProvider } from "./providers.js";
import { PROVIDER_MODELS as MODELS } from "open-sse/config/providerModels.js";

const PASSTHROUGH_PROVIDERS = new Set(
  Object.entries(AI_PROVIDERS)
    .filter(([, p]) => p.passthroughModels)
    .map(([key]) => key)
);

export function isValidModel(aliasOrId, modelId) {
  if (isOpenAICompatibleProvider(aliasOrId)) return true;
  if (PASSTHROUGH_PROVIDERS.has(aliasOrId)) return true;
  const models = MODELS[aliasOrId];
  if (!models) return false;
  return models.some(m => m.id === modelId);
}

export const AI_MODELS = Object.entries(MODELS).flatMap(([alias, models]) =>
  models.map(m => ({ provider: alias, model: m.id, name: m.name }))
);

export const getModelKind = (m, fallback = null) => m?.kind || m?.type || fallback;

export const CAPACITY_META = {
  vision: { icon: "visibility", label: "Vision", desc: "Supports image input", color: "text-blue-500" },
  reasoning: { icon: "neurology", label: "Reasoning", desc: "Supports reasoning / thinking", color: "text-amber-500" },
};

export const MEDIA_GENERATOR_META = {
  image: {
    icon: "brush",
    label: "Image Generation",
    shortLabel: "Image",
    desc: "Generate images via /v1/images/generations",
    color: "text-pink-500",
  },
  video: {
    icon: "movie",
    label: "Video Generation",
    shortLabel: "Video",
    desc: "Generate videos via /v1/videos/generations",
    color: "text-violet-500",
  },
  tts: {
    icon: "record_voice_over",
    label: "Text to Speech",
    shortLabel: "TTS",
    desc: "Synthesize speech via /v1/audio/speech",
    color: "text-emerald-500",
  },
  stt: {
    icon: "mic",
    label: "Speech to Text",
    shortLabel: "STT",
    desc: "Transcribe audio via /v1/audio/transcriptions",
    color: "text-cyan-500",
  },
  embedding: {
    icon: "data_array",
    label: "Embedding",
    shortLabel: "Embed",
    desc: "Generate embeddings via /v1/embeddings",
    color: "text-indigo-500",
  },
};

export const MEDIA_GENERATOR_KINDS = Object.freeze(Object.keys(MEDIA_GENERATOR_META));

export function sanitizeMediaKinds(mediaKinds) {
  if (!Array.isArray(mediaKinds)) return [];
  const valid = new Set(MEDIA_GENERATOR_KINDS);
  return Array.from(
    new Set(
      mediaKinds
        .map((k) => (typeof k === "string" ? k.trim() : ""))
        .filter((k) => valid.has(k))
    )
  );
}

export function getModelMediaKinds(model) {
  const kinds = new Set(sanitizeMediaKinds(model?.mediaKinds));
  const rawKind = getModelKind(model);
  if (rawKind && MEDIA_GENERATOR_KINDS.includes(rawKind)) {
    kinds.add(rawKind);
  }
  return Array.from(kinds);
}

export function modelSupportsMediaKind(model, kind) {
  if (!model || !kind) return false;
  if (getModelKind(model) === kind) return true;
  if (Array.isArray(model.kinds) && model.kinds.includes(kind)) return true;
  return getModelMediaKinds(model).includes(kind);
}

export const STT_TRANSPORT_META = {
  "gemini-live": {
    label: "Gemini Live (realtime WebSocket)",
    desc: "Streams audio over bidiGenerateContent and returns incremental transcription segments",
  },
};

export const STT_TRANSPORTS = Object.freeze(Object.keys(STT_TRANSPORT_META));

export function isSttTransport(transport) {
  if (typeof transport !== "string") return false;
  return Object.prototype.hasOwnProperty.call(STT_TRANSPORT_META, transport.trim());
}
