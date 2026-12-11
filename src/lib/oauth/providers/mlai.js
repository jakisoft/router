import crypto from "crypto";
import {
  buildMlaiHeaders,
  MLAI_CLIENT_SURFACE,
  MLAI_DEFAULT_CALLBACK_PORT,
  MLAI_SERVER_URL,
} from "open-sse/config/mlai.js";
import { MLAI_CONFIG } from "../constants/oauth.js";

function normalizeMlaiExpiresMs(expires) {
  const num = Number(expires);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num > 1e12 ? num : num * 1000;
}

function resolveCallbackPort(redirectUri) {
  try {
    const parsed = new URL(redirectUri);
    const port = Number(parsed.port);
    if (Number.isInteger(port) && port >= 1024 && port < 65536) {
      return String(port);
    }
  } catch {
  }
  return String(MLAI_DEFAULT_CALLBACK_PORT);
}

const mlai = {
  config: MLAI_CONFIG,
  flowType: "authorization_code_pkce",
  pkceVerifierBytes: 32,
  callbackPath: "/callback",
  prepareConfig: async (config) => ({
    ...config,
    loginTraceID: crypto.randomBytes(24).toString("base64url"),
  }),
  buildAuthUrl: (config, redirectUri, state, codeChallenge) => {
    const baseUrl = config.authorizeUrl || `${MLAI_SERVER_URL}/clients/auth`;
    const url = new URL(baseUrl);
    url.searchParams.set("port", resolveCallbackPort(redirectUri));
    url.searchParams.set("state", state);
    url.searchParams.set("challenge", codeChallenge);
    url.searchParams.set("surface", config.surface || MLAI_CLIENT_SURFACE);
    url.searchParams.set("label", "jakyrouter");
    return url.toString();
  },
  exchangeToken: async (config, code, _redirectUri, codeVerifier) => {
    const tokenUrl = config.tokenUrl || `${MLAI_SERVER_URL}/api/clients`;
    const trimmed = String(code || "").trim();

    if (trimmed.startsWith("mlaid_")) {
      const verifyRes = await fetch(tokenUrl, {
        method: "POST",
        headers: buildMlaiHeaders(trimmed),
        body: JSON.stringify({ action: "identity" }),
      });
      if (!verifyRes.ok) {
        const errText = await verifyRes.text().catch(() => "");
        throw new Error(`ML.ai token verification failed (${verifyRes.status}): ${errText}`);
      }
      const identity = await verifyRes.json().catch(() => ({}));
      return {
        token: trimmed,
        expires: identity?.expires || identity?.device?.expires || null,
        surface: identity?.surface || MLAI_CLIENT_SURFACE,
        deviceId: identity?.deviceId || identity?.device?.id || null,
        identity,
      };
    }

    const response = await fetch(tokenUrl, {
      method: "POST",
      headers: buildMlaiHeaders(),
      body: JSON.stringify({
        action: "exchange",
        code: trimmed,
        verifier: codeVerifier,
      }),
    });

    if (!response.ok) {
      const error = await response.text().catch(() => "");
      throw new Error(`ML.ai token exchange failed (${response.status}): ${error}`);
    }

    const data = await response.json();
    if (typeof data?.token !== "string" || !data.token.startsWith("mlaid_")) {
      throw new Error("ML.ai token exchange returned an invalid token");
    }
    return data;
  },
  postExchange: async (tokens) => {
    const token = tokens?.token;
    if (!token) return { identity: null, whoami: null };

    let identity = tokens.identity || null;
    if (!identity) {
      try {
        const res = await fetch(`${MLAI_SERVER_URL}/api/clients`, {
          method: "POST",
          headers: buildMlaiHeaders(token),
          body: JSON.stringify({ action: "identity" }),
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) identity = await res.json();
      } catch {
      }
    }

    let whoami = null;
    try {
      const res = await fetch(`${MLAI_SERVER_URL}/api/laptop`, {
        method: "POST",
        headers: buildMlaiHeaders(token),
        body: JSON.stringify({ action: "whoami" }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) whoami = await res.json();
    } catch {
    }

    return { identity, whoami };
  },
  mapTokens: (tokens, extra) => {
    const identity = extra?.identity || tokens?.identity || {};
    const whoami = extra?.whoami || {};
    const user = identity?.user || whoami?.user || {};

    const email =
      user?.email ||
      identity?.email ||
      whoami?.email ||
      null;
    const displayName =
      user?.name ||
      identity?.name ||
      whoami?.name ||
      identity?.label ||
      email ||
      "ML.ai Code";
    const userId =
      user?.id ||
      identity?.userId ||
      whoami?.userId ||
      null;
    const deviceId =
      tokens?.deviceId ||
      tokens?.device?.id ||
      identity?.deviceId ||
      identity?.device?.id ||
      null;
    const plan =
      user?.plan ||
      identity?.plan ||
      whoami?.plan ||
      null;

    const expiresMs = normalizeMlaiExpiresMs(tokens?.expires);
    const expiresIn = expiresMs
      ? Math.max(60, Math.floor((expiresMs - Date.now()) / 1000))
      : 30 * 24 * 60 * 60;
    const expiresAt = expiresMs
      ? new Date(expiresMs).toISOString()
      : new Date(Date.now() + expiresIn * 1000).toISOString();

    return {
      accessToken: tokens.token,
      refreshToken: tokens.token,
      expiresIn,
      expiresAt,
      ...(email ? { email } : {}),
      ...(displayName ? { displayName } : {}),
      providerSpecificData: {
        authMethod: "oauth",
        serverUrl: MLAI_SERVER_URL,
        surface: tokens?.surface || MLAI_CLIENT_SURFACE,
        deviceId,
        userId,
        plan,
      },
    };
  },
};

export default mlai;
