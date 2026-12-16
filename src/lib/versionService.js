import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import pkg from "../../package.json" with { type: "json" };
import { UPDATER_CONFIG, GITHUB_CONFIG } from "@/shared/constants/config";

const NPM_PACKAGE_NAME = UPDATER_CONFIG.npmPackageName;
const GITHUB_LATEST_RELEASE_URL = "https://api.github.com/repos/jakisoft/router/releases/latest";
const VERSION_CACHE_TTL_MS = 3600000;

const versionCache = (globalThis.__jakyVersionServiceCache ??= {
  data: null,
  fetchedAt: 0,
});

function fetchJson(url) {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      {
        timeout: 5500,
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
        res.on("data", (chunk) => {
          data += chunk;
        });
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
    req.on("timeout", () => {
      req.destroy();
      resolve(null);
    });
  });
}

export function compareVersions(a, b) {
  const pa = String(a || "0.0.0").replace(/^v/i, "").split("-")[0].split(".").map(Number);
  const pb = String(b || "0.0.0").replace(/^v/i, "").split("-")[0].split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    const na = Number.isFinite(pa[i]) ? pa[i] : 0;
    const nb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

function summarizeReleaseNotes(body) {
  const raw = String(body || "").trim();
  if (!raw) return "";
  const cleaned = raw
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (cleaned.length <= 900) return cleaned;
  return `${cleaned.slice(0, 897).trimEnd()}...`;
}

export function detectDeploymentInfo() {
  const cwd = process.cwd();
  const isDocker = fs.existsSync("/.dockerenv") || process.env.DOCKER === "1";
  const hasGit = fs.existsSync(path.join(cwd, ".git"));
  const isPm2 = process.env.pm_id !== undefined || Boolean(process.env.PM2_HOME && process.env.name);
  const pm2ProcessName = process.env.name || "jaky-router";
  const isProduction = process.env.NODE_ENV === "production";

  if (isDocker) {
    return {
      mode: "docker",
      label: "Docker Container",
      canAutoUpdate: false,
      cwd,
      pm2ProcessName: null,
      manualCmd: "docker compose pull && docker compose up -d",
      reason: "Docker containers should be updated by pulling the latest image.",
    };
  }

  if (hasGit && isPm2) {
    return {
      mode: "git-pm2",
      label: `Git + PM2 (${pm2ProcessName})`,
      canAutoUpdate: true,
      cwd,
      pm2ProcessName,
      manualCmd: `git pull --ff-only && npm install && npm run build && pm2 restart ${pm2ProcessName} --update-env`,
      reason: null,
    };
  }

  if (hasGit) {
    return {
      mode: "git-source",
      label: isProduction ? "Git Source" : "Git Source (Dev)",
      canAutoUpdate: isProduction,
      cwd,
      pm2ProcessName: null,
      manualCmd: "git pull --ff-only && npm install && npm run build",
      reason: isProduction ? null : "Auto-update is disabled while running in development mode.",
    };
  }

  return {
    mode: "npm-global",
    label: "NPM Global CLI",
    canAutoUpdate: isProduction,
    cwd,
    pm2ProcessName: null,
    manualCmd: UPDATER_CONFIG.installCmdLatest,
    reason: isProduction ? null : "Auto-update is only available in production build.",
  };
}

async function fetchLatestReleaseInfo() {
  const [npmData, ghData] = await Promise.all([
    fetchJson(`https://registry.npmjs.org/${NPM_PACKAGE_NAME}/latest`),
    fetchJson(GITHUB_LATEST_RELEASE_URL),
  ]);

  const npmVersion = npmData?.version ? String(npmData.version).replace(/^v/i, "") : null;
  const ghVersion = ghData?.tag_name ? String(ghData.tag_name).replace(/^v/i, "") : null;

  let latestVersion = null;
  let source = null;

  if (npmVersion && ghVersion) {
    if (compareVersions(ghVersion, npmVersion) > 0) {
      latestVersion = ghVersion;
      source = "github";
    } else {
      latestVersion = npmVersion;
      source = "npm";
    }
  } else if (npmVersion) {
    latestVersion = npmVersion;
    source = "npm";
  } else if (ghVersion) {
    latestVersion = ghVersion;
    source = "github";
  }

  const releaseUrl = ghData?.html_url || (latestVersion ? `${GITHUB_CONFIG.releasesUrl}/tag/v${latestVersion}` : GITHUB_CONFIG.releasesUrl);
  const releaseName = ghData?.name || (latestVersion ? `JakyRouter v${latestVersion}` : "");
  const releaseNotes = summarizeReleaseNotes(ghData?.body || "");
  const publishedAt = ghData?.published_at || null;

  return {
    latestVersion,
    npmVersion,
    githubVersion: ghVersion,
    source,
    releaseUrl,
    releaseName,
    releaseNotes,
    publishedAt,
  };
}

export async function checkLatestVersion({ force = false } = {}) {
  const now = Date.now();
  let remote = versionCache.data;

  if (force || !remote || now - versionCache.fetchedAt >= VERSION_CACHE_TTL_MS) {
    const fresh = await fetchLatestReleaseInfo();
    if (fresh.latestVersion || !remote) {
      versionCache.data = fresh;
      versionCache.fetchedAt = now;
      remote = fresh;
    }
  }

  const currentVersion = pkg.version;
  const latestVersion = remote?.latestVersion || null;
  const hasUpdate = latestVersion ? compareVersions(latestVersion, currentVersion) > 0 : false;
  const deploy = detectDeploymentInfo();

  return {
    currentVersion,
    latestVersion,
    npmVersion: remote?.npmVersion || null,
    githubVersion: remote?.githubVersion || null,
    hasUpdate,
    source: remote?.source || null,
    releaseUrl: remote?.releaseUrl || GITHUB_CONFIG.releasesUrl,
    releaseName: remote?.releaseName || "",
    releaseNotes: remote?.releaseNotes || "",
    publishedAt: remote?.publishedAt || null,
    packageName: NPM_PACKAGE_NAME,
    installCmd: UPDATER_CONFIG.installCmdLatest,
    releasesUrl: GITHUB_CONFIG.releasesUrl,
    deployMode: deploy.mode,
    deployLabel: deploy.label,
    canAutoUpdate: deploy.canAutoUpdate,
    autoUpdateDisabledReason: deploy.reason,
    manualCmd: deploy.manualCmd,
    checkedAt: versionCache.fetchedAt || now,
  };
}
