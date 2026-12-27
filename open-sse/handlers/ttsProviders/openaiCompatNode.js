import { Buffer } from "node:buffer";

export default {
  async synthesize(text, model, credentials, responseFormat = "mp3") {
    const key = credentials?.apiKey || credentials?.accessToken;
    if (!key) throw new Error("API key required for custom TTS provider");

    let ttsModel = model || "tts-1";
    let voice = "alloy";
    if (model && model.includes("/")) {
      const idx = model.lastIndexOf("/");
      const maybeModel = model.slice(0, idx);
      const maybeVoice = model.slice(idx + 1);
      if (maybeModel && maybeVoice) {
        ttsModel = maybeModel;
        voice = maybeVoice;
      }
    }

    const rawBaseUrl = credentials?.providerSpecificData?.baseUrl || credentials?.baseUrl || "https://api.openai.com/v1";
    const baseUrl = rawBaseUrl.replace(/\/+$/, "").replace(/\/audio\/speech$/, "");
    const format = responseFormat === "json" ? "mp3" : (responseFormat || "mp3");
    const res = await fetch(`${baseUrl}/audio/speech`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: ttsModel,
        voice,
        input: text,
        response_format: format,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      let msg = errText || `TTS request failed: ${res.status}`;
      try {
        const parsed = JSON.parse(errText);
        msg = parsed?.error?.message || parsed?.error || parsed?.message || msg;
      } catch {}
      const err = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
      err.status = res.status;
      throw err;
    }
    const buf = await res.arrayBuffer();
    return { base64: Buffer.from(buf).toString("base64"), format };
  },
};
