import { spawn, execSync } from "child_process";
import path from "path";
import fs from "fs";
import os from "os";
import pkg from "../../package.json" with { type: "json" };
import { UPDATER_CONFIG } from "@/shared/constants/config";
import { detectDeploymentInfo, compareVersions, checkLatestVersion } from "@/lib/versionService";

const KILL_TIMEOUT_MS = 5000;
const PROCESS_WAIT_MS = 1500;

export function resolveDataDir() {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (fs.existsSync("/var/lib/9router")) return "/var/lib/9router";
  const baseDir = process.platform === "win32"
    ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "jakyrouter")
    : path.join(os.homedir(), ".jakyrouter");
  if (fs.existsSync(baseDir)) return baseDir;
  const legacyDir = process.platform === "win32"
    ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "9router")
    : path.join(os.homedir(), ".9router");
  if (fs.existsSync(legacyDir)) return legacyDir;
  return baseDir;
}

function getStatusFilePath() {
  return path.join(resolveDataDir(), "update", "status.json");
}

function isPidAlive(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

export function getUpdateStatus() {
  const statusFile = getStatusFilePath();
  if (!fs.existsSync(statusFile)) return null;
  try {
    const raw = fs.readFileSync(statusFile, "utf8");
    const status = JSON.parse(raw);
    if (!status || typeof status !== "object") return null;

    if (!status.done && status.pid && !isPidAlive(Number(status.pid))) {
      const age = Date.now() - Number(status.updatedAt || status.startedAt || 0);
      if (age > 8000) {
        status.done = true;
        status.success = false;
        status.phase = "error";
        status.error = status.error || "Updater process terminated unexpectedly";
        status.finishedAt = Date.now();
        try {
          fs.writeFileSync(statusFile, JSON.stringify(status, null, 2));
        } catch {}
      }
    }

    return {
      ...status,
      running: !status.done,
      liveVersion: pkg.version,
    };
  } catch {
    return null;
  }
}

function killMitmByPidFile() {
  try {
    const mitmPidFile = path.join(resolveDataDir(), "mitm", ".mitm.pid");
    if (!fs.existsSync(mitmPidFile)) return;
    const pid = parseInt(fs.readFileSync(mitmPidFile, "utf8").trim(), 10);
    if (!pid) return;

    if (process.platform === "win32") {
      try { execSync(`taskkill /F /T /PID ${pid}`, { stdio: "ignore", windowsHide: true, timeout: 3000 }); } catch {
        try { execSync(`powershell -NonInteractive -WindowStyle Hidden -Command "Stop-Process -Id ${pid} -Force"`, { stdio: "ignore", windowsHide: true, timeout: 3000 }); } catch {}
      }
    } else {
      try {
        execSync(`sudo -n kill -9 ${pid} 2>/dev/null`, { stdio: "ignore", timeout: 3000 });
      } catch {
        try { process.kill(pid, "SIGKILL"); } catch {}
      }
    }
    try { fs.unlinkSync(mitmPidFile); } catch {}
  } catch {}
}

function collectAppPids() {
  const pids = [];
  const platform = process.platform;

  if (platform === "win32") {
    try {
      const psCmd = `powershell -NonInteractive -WindowStyle Hidden -Command "Get-WmiObject Win32_Process -Filter 'Name=\\"node.exe\\"' | Select-Object ProcessId,CommandLine | ConvertTo-Csv -NoTypeInformation"`;
      const output = execSync(psCmd, { encoding: "utf8", windowsHide: true, timeout: KILL_TIMEOUT_MS });
      const lines = output.split("\n").slice(1).filter((l) => l.trim());
      lines.forEach((line) => {
        const lower = line.toLowerCase();
        const isAppProcess =
          lower.includes("@jakisoft/router") ||
          lower.includes("jakyrouter") ||
          lower.includes("9router") ||
          lower.includes("next-server") ||
          lower.includes("\\bin\\app\\") ||
          lower.includes("/bin/app/") ||
          lower.includes("cli.js");
        if (isAppProcess) {
          const match = line.match(/^"(\d+)"/);
          if (match && match[1] && match[1] !== process.pid.toString()) pids.push(match[1]);
        }
      });
    } catch {}

    for (const procName of ["cloudflared", "tray_windows_release"]) {
      try {
        const cmd = `powershell -NonInteractive -WindowStyle Hidden -Command "Get-Process ${procName} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id"`;
        const out = execSync(cmd, { encoding: "utf8", windowsHide: true, timeout: KILL_TIMEOUT_MS });
        out.split("\n").forEach((l) => {
          const pid = l.trim();
          if (pid && !isNaN(pid)) pids.push(pid);
        });
      } catch {}
    }
  } else {
    try {
      const output = execSync("ps aux 2>/dev/null", { encoding: "utf8", timeout: KILL_TIMEOUT_MS });
      output.split("\n").forEach((line) => {
        const isAppProcess =
          line.includes("@jakisoft/router") ||
          line.includes("jakyrouter") ||
          line.includes("9router") ||
          line.includes("next-server") ||
          line.includes("cloudflared") ||
          line.includes("/bin/app/") ||
          line.includes("tray_darwin") ||
          line.includes("tray_linux");
        if (isAppProcess) {
          const parts = line.trim().split(/\s+/);
          const pid = parts[1];
          if (pid && !isNaN(pid) && pid !== process.pid.toString()) pids.push(pid);
        }
      });
    } catch {}
  }

  return pids;
}

function resolveBundledUpdaterPath() {
  if (process.env.UPDATER_SCRIPT_PATH && fs.existsSync(process.env.UPDATER_SCRIPT_PATH)) {
    return process.env.UPDATER_SCRIPT_PATH;
  }
  const fromCwd = path.join(process.cwd(), "src", "lib", "updater", "updater.js");
  if (fs.existsSync(fromCwd)) return fromCwd;
  const fromParent = path.join(process.cwd(), "..", "src", "lib", "updater", "updater.js");
  if (fs.existsSync(fromParent)) return fromParent;
  return fromCwd;
}

function ensureRuntimeUpdater(bundledPath) {
  try {
    if (!bundledPath || !fs.existsSync(bundledPath)) return bundledPath;
    const runtimeDir = path.join(resolveDataDir(), "runtime", "updater");
    const runtimePath = path.join(runtimeDir, "updater.js");
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.copyFileSync(bundledPath, runtimePath);
    return runtimePath;
  } catch {
    return bundledPath;
  }
}

export async function killAppProcesses() {
  killMitmByPidFile();
  const pids = collectAppPids();
  const platform = process.platform;

  pids.forEach((pid) => {
    try {
      if (platform === "win32") {
        execSync(`taskkill /F /PID ${pid} 2>nul`, { stdio: "ignore", shell: true, windowsHide: true, timeout: 3000 });
      } else {
        execSync(`kill -9 ${pid} 2>/dev/null`, { stdio: "ignore", timeout: 3000 });
      }
    } catch {}
  });

  if (pids.length > 0) {
    await new Promise((r) => setTimeout(r, PROCESS_WAIT_MS));
  }
}

function resolveRelaunchCommand() {
  const isWin = process.platform === "win32";
  const npx = isWin ? "npx.cmd" : "npx";
  return { cmd: npx, args: [UPDATER_CONFIG.npmPackageName] };
}

export async function startAutoUpdate({
  triggeredBy = "web",
  targetVersion = "",
  telegramMessageId = null,
} = {}) {
  const existing = getUpdateStatus();
  if (existing && existing.running) {
    return {
      ok: true,
      alreadyRunning: true,
      status: existing,
    };
  }

  const latestCheck = await checkLatestVersion({ force: true });
  const resolvedTarget = targetVersion || latestCheck.latestVersion || "";
  if (resolvedTarget && compareVersions(resolvedTarget, pkg.version) <= 0) {
    return {
      ok: false,
      upToDate: true,
      statusCode: 409,
      error: `JakyRouter is already up to date (v${pkg.version}). Duplicate update skipped.`,
      deployMode: latestCheck.deployMode,
      manualCmd: latestCheck.manualCmd,
    };
  }

  const deploy = detectDeploymentInfo();
  if (!deploy.canAutoUpdate) {
    return {
      ok: false,
      statusCode: 403,
      error: deploy.reason || `Auto-update is not supported in ${deploy.label} mode`,
      deployMode: deploy.mode,
      manualCmd: deploy.manualCmd,
    };
  }

  if (deploy.mode === "git-pm2" || deploy.mode === "git-source") {
    try {
      const dirty = execSync("git status --porcelain --untracked-files=no", {
        cwd: deploy.cwd,
        encoding: "utf8",
        timeout: 4000,
      }).trim();
      if (dirty) {
        return {
          ok: false,
          statusCode: 409,
          error: "Repository has uncommitted local changes. Commit or stash them before running auto-update.",
          deployMode: deploy.mode,
          manualCmd: deploy.manualCmd,
        };
      }
    } catch (err) {
      return {
        ok: false,
        statusCode: 500,
        error: `Git check failed: ${err.message}`,
        deployMode: deploy.mode,
        manualCmd: deploy.manualCmd,
      };
    }
  }

  const updaterPath = ensureRuntimeUpdater(resolveBundledUpdaterPath());
  if (!updaterPath || !fs.existsSync(updaterPath)) {
    return {
      ok: false,
      statusCode: 500,
      error: "Updater worker script not found",
      deployMode: deploy.mode,
      manualCmd: deploy.manualCmd,
    };
  }

  const runId = `upd-${Date.now()}`;
  const isTray = process.env.TRAY_MODE === "1";
  const relaunch = resolveRelaunchCommand();
  const relaunchArgs = isTray
    ? [...relaunch.args, "--tray", "--skip-update"]
    : [...relaunch.args, "--skip-update"];

  const initialStatus = {
    runId,
    pid: null,
    mode: deploy.mode,
    triggeredBy,
    packageName: UPDATER_CONFIG.npmPackageName,
    currentVersion: pkg.version,
    targetVersion: targetVersion || "",
    resolvedVersion: null,
    phase: "starting",
    percent: 5,
    steps: deploy.mode === "git-pm2" || deploy.mode === "git-source"
      ? [
          { id: "preflight", label: "Preflight & Backup DB", status: "active" },
          { id: "download", label: "Fetch & Pull Source", status: "pending" },
          { id: "install", label: "Install Dependencies", status: "pending" },
          { id: "build", label: "Build Production", status: "pending" },
          { id: "restart", label: "Restart Service", status: "pending" },
          { id: "verify", label: "Verify Health", status: "pending" },
        ]
      : [
          { id: "preflight", label: "Preflight & Backup DB", status: "active" },
          { id: "wait", label: "Wait for Process Exit", status: "pending" },
          { id: "install", label: `Install ${UPDATER_CONFIG.npmPackageName}@latest`, status: "pending" },
          { id: "restart", label: "Relaunch Service", status: "pending" },
          { id: "verify", label: "Verify Health", status: "pending" },
        ],
    startedAt: Date.now(),
    updatedAt: Date.now(),
    finishedAt: null,
    done: false,
    success: false,
    error: null,
    logTail: [`[updater] Initializing ${deploy.label} update...`],
    telegramMessageId: telegramMessageId || null,
    running: true,
    liveVersion: pkg.version,
  };

  try {
    const updateDir = path.join(resolveDataDir(), "update");
    fs.mkdirSync(updateDir, { recursive: true });
    fs.writeFileSync(getStatusFilePath(), JSON.stringify(initialStatus, null, 2));
  } catch {}

  const child = spawn(process.execPath, [updaterPath], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: {
      ...process.env,
      UPDATER_MODE: deploy.mode,
      UPDATER_CWD: deploy.cwd,
      UPDATER_PM2_NAME: deploy.pm2ProcessName || "jaky-router",
      UPDATER_RUN_ID: runId,
      UPDATER_TRIGGERED_BY: triggeredBy,
      UPDATER_CURRENT_VERSION: pkg.version,
      UPDATER_TARGET_VERSION: targetVersion || "",
      UPDATER_DATA_DIR: resolveDataDir(),
      UPDATER_PKG_NAME: UPDATER_CONFIG.npmPackageName,
      UPDATER_PORT: String(UPDATER_CONFIG.statusPort),
      UPDATER_TAIL_LINES: "20",
      UPDATER_RETRIES: String(UPDATER_CONFIG.installRetries),
      UPDATER_RETRY_DELAY_MS: String(UPDATER_CONFIG.installRetryDelayMs),
      UPDATER_LINGER_MS: "15000",
      UPDATER_WAIT_MIN_MS: String(UPDATER_CONFIG.waitForExitMinMs),
      UPDATER_WAIT_MAX_MS: String(UPDATER_CONFIG.waitForExitMaxMs),
      UPDATER_WAIT_CHECK_MS: String(UPDATER_CONFIG.waitForExitCheckMs),
      UPDATER_APP_PORT: String(process.env.PORT || UPDATER_CONFIG.appPort),
      UPDATER_RELAUNCH: deploy.mode === "npm-global" ? "1" : "0",
      UPDATER_RELAUNCH_CMD: relaunch.cmd,
      UPDATER_RELAUNCH_ARGS: JSON.stringify(relaunchArgs),
      UPDATER_TG_TOKEN: process.env.TELEGRAM_BOT_TOKEN || "",
      UPDATER_TG_CHAT_ID: process.env.TELEGRAM_OWNER_ID || "",
      ...(telegramMessageId ? { UPDATER_TG_MESSAGE_ID: String(telegramMessageId) } : {}),
    },
  });
  child.unref();

  initialStatus.pid = child.pid || null;
  try {
    fs.writeFileSync(getStatusFilePath(), JSON.stringify(initialStatus, null, 2));
  } catch {}

  if (deploy.mode === "npm-global") {
    try {
      await killAppProcesses();
    } catch {}
    setTimeout(() => process.exit(0), UPDATER_CONFIG.exitDelayMs);
  }

  return {
    ok: true,
    alreadyRunning: false,
    status: initialStatus,
  };
}

export function spawnUpdaterAndExit(packageName = UPDATER_CONFIG.npmPackageName) {
  startAutoUpdate({ triggeredBy: "web", targetVersion: "" }).catch(() => {});
  return packageName;
}
