export const MLAI_SERVER_URL = "https://code.ml.ai";
export const MLAI_CLIENT_SURFACE = "laptop";
export const MLAI_CLIENT_VERSION = "0.3.60";
export const MLAI_PROTOCOL_VERSION = "1";
export const MLAI_DEFAULT_CALLBACK_PORT = 20128;
export const MLAI_DEFAULT_MODEL = "pixis-opus";

export function buildMlaiHeaders(token = null) {
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-MLAI-Client": MLAI_CLIENT_SURFACE,
    "X-MLAI-Version": MLAI_CLIENT_VERSION,
    "X-MLAI-Protocol": MLAI_PROTOCOL_VERSION,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}
