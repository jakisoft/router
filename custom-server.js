const http = require("http");
const net = require("net");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { pathToFileURL } = require("url");

const origCreate = http.createServer.bind(http);

const PEER_TOKEN = crypto.randomBytes(24).toString("hex");
process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;

const CLOUDFLARE_IPV4_CIDRS = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
];

const EXTRA_TRUSTED_PROXIES = new Set(
  String(process.env.TRUSTED_PROXY_IPS || "")
    .split(",")
    .map((s) => normalizeIp(s))
    .filter(Boolean)
);

const TRUST_CF_HEADERS =
  process.env.TRUST_CF_HEADERS === "1" ||
  process.env.TRUST_CF_HEADERS === "true";

function normalizeIp(val) {
  if (!val) return "";
  let s = String(val).trim();
  if (!s) return "";
  if (s.startsWith("[")) {
    const idx = s.indexOf("]");
    if (idx !== -1) s = s.slice(1, idx);
  } else if (s.includes(".") && s.includes(":") && s.indexOf(":") === s.lastIndexOf(":")) {
    s = s.slice(0, s.indexOf(":"));
  }
  if (s.toLowerCase().startsWith("::ffff:")) {
    s = s.slice(7);
  }
  if (s.includes("%")) {
    s = s.slice(0, s.indexOf("%"));
  }
  s = s.trim().toLowerCase();
  return net.isIP(s) ? s : "";
}

function ipv4ToInt(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function isIpv4InCidr(ip, cidr) {
  const [base, bitsStr] = cidr.split("/");
  const bits = Number(bitsStr);
  const ipInt = ipv4ToInt(ip);
  const baseInt = ipv4ToInt(base);
  if (ipInt === null || baseInt === null || !Number.isInteger(bits)) return false;
  if (bits === 0) return true;
  const mask = (~((1 << (32 - bits)) - 1)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function isCloudflareIp(ip) {
  const norm = normalizeIp(ip);
  if (!norm) return false;
  if (net.isIP(norm) === 4) {
    return CLOUDFLARE_IPV4_CIDRS.some((cidr) => isIpv4InCidr(norm, cidr));
  }
  return (
    norm.startsWith("2400:cb00:") ||
    norm.startsWith("2606:4700:") ||
    norm.startsWith("2803:f800:") ||
    norm.startsWith("2405:b500:") ||
    norm.startsWith("2405:8100:") ||
    norm.startsWith("2a06:98c0:") ||
    norm.startsWith("2c0f:f248:")
  );
}

function isTrustedProxy(ip) {
  const norm = normalizeIp(ip);
  if (!norm) return false;
  if (EXTRA_TRUSTED_PROXIES.has(norm)) return true;
  if (norm === "127.0.0.1" || norm === "::1" || norm.startsWith("127.")) return true;
  if (net.isIP(norm) === 4) {
    const v = ipv4ToInt(norm);
    if (v !== null) {
      const a = (v >>> 24) & 255;
      const b = (v >>> 16) & 255;
      if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return true;
    }
  } else if (norm.startsWith("fc") || norm.startsWith("fd") || norm.startsWith("fe80:")) {
    return true;
  }
  return false;
}

function resolveRealClientIp(req) {
  const socketIp = normalizeIp(req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : "") || "127.0.0.1";
  if (!isTrustedProxy(socketIp)) {
    return { realClientIp: socketIp, viaProxy: false };
  }

  const xRealIp = normalizeIp(req.headers["x-real-ip"]);
  const xffRaw = req.headers["x-forwarded-for"];
  const cfIp = normalizeIp(req.headers["cf-connecting-ip"]);

  let proxyPeerIp = "";
  if (xRealIp) {
    proxyPeerIp = xRealIp;
  } else if (xffRaw) {
    const parts = String(xffRaw)
      .split(",")
      .map((s) => normalizeIp(s))
      .filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      if (!isTrustedProxy(parts[i])) {
        proxyPeerIp = parts[i];
        break;
      }
    }
    if (!proxyPeerIp && parts.length > 0) {
      proxyPeerIp = parts[parts.length - 1];
    }
  }

  if (cfIp && (TRUST_CF_HEADERS || isCloudflareIp(proxyPeerIp))) {
    return { realClientIp: cfIp, viaProxy: true };
  }

  if (proxyPeerIp) {
    return { realClientIp: proxyPeerIp, viaProxy: true };
  }

  return { realClientIp: socketIp, viaProxy: Boolean(xRealIp || xffRaw) };
}

let backgroundRefreshStarted = false;

function startBackgroundTokenRefreshFromCustomServer() {
  if (backgroundRefreshStarted) return;
  backgroundRefreshStarted = true;
  const modPath = path.join(__dirname, "src", "sse", "services", "backgroundTokenRefresh.js");
  import(pathToFileURL(modPath).href)
    .then((m) => {
      try {
        m.startBackgroundTokenRefresh();
      } catch (e) {
        console.error("[BackgroundTokenRefresh] start failed:", e && e.message ? e.message : e);
      }
      const stop = () => {
        try {
          m.stopBackgroundTokenRefresh();
        } catch {
        }
      };
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    })
    .catch((e) => {
      if (process.env.DEBUG_BACKGROUND_TOKEN_REFRESH) {
        console.error("[BackgroundTokenRefresh] import failed:", e && e.message ? e.message : e);
      }
    });
}

http.createServer = (...args) => {
  const handler = args.find((a) => typeof a === "function");
  const rest = args.filter((a) => typeof a !== "function");
  if (!handler) return origCreate(...args);
  const wrapped = (req, res) => {
    delete req.headers["x-9r-real-ip"];
    delete req.headers["x-9r-peer-token"];
    delete req.headers["x-9r-via-proxy"];

    const { realClientIp, viaProxy } = resolveRealClientIp(req);
    req.headers["x-9r-real-ip"] = realClientIp;
    req.headers["x-real-ip"] = realClientIp;
    req.headers["x-9r-peer-token"] = PEER_TOKEN;
    if (viaProxy) req.headers["x-9r-via-proxy"] = "1";
    return handler(req, res);
  };
  const server = origCreate(...rest, wrapped);
  server.once("listening", () => {
    startBackgroundTokenRefreshFromCustomServer();
  });
  const origEmit = server.emit;
  server.emit = function (event, ...eventArgs) {
    const [req, socket, head] = eventArgs;
    if (event !== "upgrade" || String(req.headers.upgrade || "").toLowerCase() !== "h2c") {
      return origEmit.call(this, event, ...eventArgs);
    }

    const contentLength = Number(req.headers["content-length"] || 0);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
      socket.destroy();
      return true;
    }
    const chunks = [head];
    let received = head.length;
    const serve = () => {
      const replay = new http.IncomingMessage(socket);
      Object.assign(replay, { method: req.method, url: req.url, headers: req.headers, complete: true });
      if (received) replay.push(Buffer.concat(chunks, received).subarray(0, contentLength));
      replay.push(null);
      const res = new http.ServerResponse(replay);
      res.shouldKeepAlive = false;
      res.assignSocket(socket);
      res.once("finish", () => socket.end());
      Promise.resolve().then(() => wrapped(replay, res)).catch((error) => {
        console.error("Failed to downgrade h2c request", error);
        socket.destroy();
      });
    };
    if (received >= contentLength) serve();
    else {
      socket.on("data", function readBody(chunk) {
        chunks.push(chunk);
        received += chunk.length;
        if (received < contentLength) return;
        socket.off("data", readBody);
        serve();
      });
      socket.resume();
    }
    delete req.headers.upgrade;
    delete req.headers["http2-settings"];
    req.headers.connection = "close";
    return true;
  };
  return server;
};

if (require.main === module) {
  const standalone = path.join(__dirname, "server.js");
  if (fs.existsSync(standalone)) {
    require(standalone);
  } else {
    const nextBin = require.resolve("next/dist/bin/next");
    process.argv = [process.argv[0], nextBin, "start", ...process.argv.slice(2)];
    require(nextBin);
  }
}
