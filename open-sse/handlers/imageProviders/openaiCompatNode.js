export default {
  buildUrl: (_model, creds) => {
    const rawBaseUrl = creds?.providerSpecificData?.baseUrl || "https://api.openai.com/v1";
    const baseUrl = rawBaseUrl.replace(/\/+$/, "").replace(/\/images(\/generations)?$/, "");
    return `${baseUrl}/images/generations`;
  },
  buildFallbackUrl: (url, status) => {
    if ((status === 404 || status === 405) && typeof url === "string" && url.endsWith("/images/generations")) {
      return url.replace(/\/images\/generations$/, "/images");
    }
    return null;
  },
  buildHeaders: (creds) => {
    const headers = { "Content-Type": "application/json" };
    const key = creds?.apiKey || creds?.accessToken;
    if (key) headers["Authorization"] = `Bearer ${key}`;
    return headers;
  },
  buildBody: (model, body) => {
    const req = {
      model,
      prompt: body.prompt,
    };
    const passthroughFields = [
      "n",
      "size",
      "quality",
      "style",
      "response_format",
      "output_format",
      "aspect_ratio",
      "background",
      "moderation",
      "seed",
      "negative_prompt",
      "image",
      "mask",
      "mask_image",
    ];
    for (const field of passthroughFields) {
      if (body[field] !== undefined && body[field] !== "") {
        req[field] = body[field];
      }
    }
    if (req.n === undefined) req.n = 1;
    return req;
  },
  normalize: (responseBody) => responseBody,
};
