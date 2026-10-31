import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const SENSITIVE_FIELDS = ["apiKey", "accessToken", "refreshToken", "idToken", "secret", "clientSecret", "token"];

export function getEncryptionKey() {
  const raw = (process.env.PRO_CREDENTIAL_KEY || "").trim();
  if (!raw) return null;
  try {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
    const buf = Buffer.from(raw, "base64");
    if (buf.length === 32) return buf;
  } catch {}
  return null;
}

export function isKeyConfigured() {
  return getEncryptionKey() !== null;
}

function isEnvelope(value) {
  if (typeof value !== "string") return false;
  try {
    const p = JSON.parse(value);
    return Boolean(p && p.v === 1 && typeof p.iv === "string" && typeof p.tag === "string" && typeof p.data === "string");
  } catch {
    return false;
  }
}

export function encryptValue(plaintext) {
  const key = getEncryptionKey();
  if (!key || typeof plaintext !== "string") return plaintext;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return JSON.stringify({
    v: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64")
  });
}

export function decryptValue(value) {
  if (!isEnvelope(value)) return value;
  const key = getEncryptionKey();
  if (!key) return value;
  try {
    const p = JSON.parse(value);
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(p.iv, "base64"));
    decipher.setAuthTag(Buffer.from(p.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(p.data, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return value;
  }
}

function mapFields(obj, fn) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const out = { ...obj };
  for (const f of SENSITIVE_FIELDS) {
    if (typeof out[f] === "string") out[f] = fn(out[f]);
  }
  if (out.providerSpecificData && typeof out.providerSpecificData === "object" && !Array.isArray(out.providerSpecificData)) {
    const spec = { ...out.providerSpecificData };
    for (const f of SENSITIVE_FIELDS) {
      if (typeof spec[f] === "string") spec[f] = fn(spec[f]);
    }
    out.providerSpecificData = spec;
  }
  return out;
}

export function encryptSensitiveFields(obj) {
  return mapFields(obj, encryptValue);
}

export function decryptSensitiveFields(obj) {
  return mapFields(obj, decryptValue);
}
