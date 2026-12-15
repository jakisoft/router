import https from "https";
import pkg from "../../../../package.json" with { type: "json" };
import { UPDATER_CONFIG, GITHUB_CONFIG } from "@/shared/constants/config";

const NPM_PACKAGE_NAME = UPDATER_CONFIG.npmPackageName;
const GITHUB_LATEST_RELEASE_URL = "https://api.github.com/repos/jakisoft/router/releases/latest";
const VERSION_CACHE_TTL_MS = 3600000;

const versionCache = (global.__jakyNpmVersionCache ??= { value: null, source: null, fetchedAt: 0 });

function fetchJson(url) {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      {
        timeout: 4500,
        headers: {
          "User-Agent": `jakyrouter/${pkg.version}`,
          Accept: "application/json",
        },
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 400) {
          res.resume();
          resolve(null);
          return;
        }
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on("error", () => resolve(null));
    req.on("timeout", () => { req.destroy(); resolve(null); });
  });
}

async function fetchLatestVersion() {
  const npmData = await fetchJson(`https://registry.npmjs.org/${NPM_PACKAGE_NAME}/latest`);
  if (npmData?.version) {
    return { version: String(npmData.version).replace(/^v/i, ""), source: "npm" };
  }
  const ghData = await fetchJson(GITHUB_LATEST_RELEASE_URL);
  if (ghData?.tag_name) {
    return { version: String(ghData.tag_name).replace(/^v/i, ""), source: "github" };
  }
  return { version: null, source: null };
}

function compareVersions(a, b) {
  const pa = String(a || "0.0.0").replace(/^v/i, "").split("-")[0].split(".").map(Number);
  const pb = String(b || "0.0.0").replace(/^v/i, "").split("-")[0].split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const na = Number.isFinite(pa[i]) ? pa[i] : 0;
    const nb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

async function getLatestVersionCached() {
  if (versionCache.value && Date.now() - versionCache.fetchedAt < VERSION_CACHE_TTL_MS) {
    return { version: versionCache.value, source: versionCache.source };
  }
  const latest = await fetchLatestVersion();
  if (latest.version) {
    versionCache.value = latest.version;
    versionCache.source = latest.source;
    versionCache.fetchedAt = Date.now();
  }
  return latest;
}

export async function GET() {
  const latest = await getLatestVersionCached();
  const currentVersion = pkg.version;
  const latestVersion = latest.version;
  const hasUpdate = latestVersion ? compareVersions(latestVersion, currentVersion) > 0 : false;

  return Response.json({
    currentVersion,
    latestVersion,
    hasUpdate,
    source: latest.source,
    packageName: NPM_PACKAGE_NAME,
    installCmd: UPDATER_CONFIG.installCmdLatest,
    releasesUrl: GITHUB_CONFIG.releasesUrl,
  });
}
