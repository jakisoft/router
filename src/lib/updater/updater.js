const { spawn, execSync } = require("child_process");
const http = require("http");
const https = require("https");
const net = require("net");
const path = require("path");
const fs = require("fs");
const os = require("os");

const mode = process.env.UPDATER_MODE || "npm-global";
const cwd = process.env.UPDATER_CWD || process.cwd();
const pm2Name = process.env.UPDATER_PM2_NAME || "jaky-router";
const packageName = process.env.UPDATER_PKG_NAME || "@jakisoft/router";
const runId = process.env.UPDATER_RUN_ID || `upd-${Date.now()}`;
const triggeredBy = process.env.UPDATER_TRIGGERED_BY || "web";
const currentVersion = process.env.UPDATER_CURRENT_VERSION || "";
const targetVersion = process.env.UPDATER_TARGET_VERSION || "";
const port = parseInt(process.env.UPDATER_PORT || "20129", 10);
const tailLines = parseInt(process.env.UPDATER_TAIL_LINES || "20", 10);
const maxRetries = parseInt(process.env.UPDATER_RETRIES || "3", 10);
const retryDelayMs = parseInt(process.env.UPDATER_RETRY_DELAY_MS || "5000", 10);
const lingerMs = parseInt(process.env.UPDATER_LINGER_MS || "15000", 10);
const waitMinMs = parseInt(process.env.UPDATER_WAIT_MIN_MS || "3000", 10);
const waitMaxMs = parseInt(process.env.UPDATER_WAIT_MAX_MS || "15000", 10);
const waitCheckMs = parseInt(process.env.UPDATER_WAIT_CHECK_MS || "500", 10);
const appPort = parseInt(process.env.UPDATER_APP_PORT || "20127", 10);
const tgToken = process.env.UPDATER_TG_TOKEN || process.env.TELEGRAM_BOT_TOKEN || "";
const tgChatId = process.env.UPDATER_TG_CHAT_ID || process.env.TELEGRAM_OWNER_ID || "";
let tgMessageId = process.env.UPDATER_TG_MESSAGE_ID ? Number(process.env.UPDATER_TG_MESSAGE_ID) : null;

function getDataDir() {
  if (process.env.UPDATER_DATA_DIR) return process.env.UPDATER_DATA_DIR;
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (fs.existsSync("/var/lib/9router")) return "/var/lib/9router";
  const preferred = process.platform === "win32"
    ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "jakyrouter")
    : path.join(os.homedir(), ".jakyrouter");
  if (fs.existsSync(preferred)) return preferred;
  const legacy = process.platform === "win32"
    ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "9router")
    : path.join(os.homedir(), ".9router");
  if (fs.existsSync(legacy)) return legacy;
  return preferred;
}

const dataDir = getDataDir();
const updateDir = path.join(dataDir, "update");
try { fs.mkdirSync(updateDir, { recursive: true }); } catch {}
const statusFile = path.join(updateDir, "status.json");
const logFile = path.join(updateDir, "install.log");
try { fs.writeFileSync(logFile, ""); } catch {}

function buildInitialSteps() {
  if (mode === "git-pm2" || mode === "git-source") {
    return [
      { id: "preflight", label: "Preflight & Backup DB", status: "pending" },
      { id: "download", label: "Fetch & Pull Source", status: "pending" },
      { id: "install", label: "Install Dependencies", status: "pending" },
      { id: "build", label: "Build Production", status: "pending" },
      { id: "restart", label: "Restart Service", status: "pending" },
      { id: "verify", label: "Verify Health", status: "pending" },
    ];
  }
  return [
    { id: "preflight", label: "Preflight & Backup DB", status: "pending" },
    { id: "wait", label: "Wait for Process Exit", status: "pending" },
    { id: "install", label: `Install ${packageName}@latest`, status: "pending" },
    { id: "restart", label: "Relaunch Service", status: "pending" },
    { id: "verify", label: "Verify Health", status: "pending" },
  ];
}

const state = {
  runId,
  pid: process.pid,
  mode,
  triggeredBy,
  packageName,
  currentVersion,
  targetVersion,
  resolvedVersion: null,
  phase: "starting",
  percent: 5,
  steps: buildInitialSteps(),
  startedAt: Date.now(),
  updatedAt: Date.now(),
  finishedAt: null,
  attempt: 0,
  maxRetries,
  done: false,
  success: false,
  exitCode: null,
  error: null,
  logTail: [],
  telegramMessageId: tgMessageId,
};

let lastTgPushAt = 0;
let tgPendingTimer = null;
let tgInFlight = false;
let tgQueuedForce = false;

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderProgressBar(pct) {
  const safe = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.round(safe / 10);
  return `[${"█".repeat(filled)}${"░".repeat(10 - filled)}] ${safe}%`;
}

function formatDuration(ms) {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) return `${sec}d`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}d`;
}

function buildTelegramHtml() {
  const statusTitle = state.done
    ? (state.success ? "✅ <b>JakyRouter Update Selesai</b>" : "❌ <b>JakyRouter Update Gagal</b>")
    : "🚀 <b>JakyRouter Auto-Update Berjalan</b>";

  const versionLine = state.resolvedVersion
    ? `<code>v${escapeHtml(state.currentVersion || "?")}</code> → <code>v${escapeHtml(state.resolvedVersion)}</code>`
    : state.targetVersion
      ? `<code>v${escapeHtml(state.currentVersion || "?")}</code> → <code>v${escapeHtml(state.targetVersion)}</code>`
      : `<code>v${escapeHtml(state.currentVersion || "?")}</code> → <code>latest</code>`;

  const modeLabel = mode === "git-pm2"
    ? `Git + PM2 (${pm2Name})`
    : mode === "git-source"
      ? "Git Source"
      : "NPM Global CLI";
  const triggerLabel = triggeredBy === "telegram" ? "Telegram Bot" : "Web Dashboard";

  const stepLines = state.steps.map((s) => {
    const icon = s.status === "done"
      ? "✅"
      : s.status === "active"
        ? "⏳"
        : s.status === "error"
          ? "❌"
          : s.status === "skipped"
            ? "⏭️"
            : "⬜";
    return `${icon} ${escapeHtml(s.label)}`;
  });

  const elapsed = formatDuration((state.finishedAt || Date.now()) - state.startedAt);
  const lines = [
    statusTitle,
    "",
    `📦 <b>Versi:</b> ${versionLine}`,
    `⚙️ <b>Mode:</b> ${escapeHtml(modeLabel)}`,
    `🧭 <b>Pemicu:</b> ${escapeHtml(triggerLabel)} • ⏱ ${elapsed}`,
    `📊 <b>Progres:</b> <code>${renderProgressBar(state.percent)}</code>`,
    "",
    ...stepLines,
  ];

  if (state.error) {
    lines.push("", `⚠️ <b>Error:</b> <code>${escapeHtml(state.error)}</code>`);
  }

  const tail = state.logTail.slice(-6);
  if (tail.length > 0) {
    const joined = tail.join("\n").slice(-700);
    lines.push("", `<blockquote expandable><code>${escapeHtml(joined)}</code></blockquote>`);
  }

  return lines.join("\n");
}

function telegramApiCall(method, payload) {
  return new Promise((resolve) => {
    if (!tgToken || !tgChatId) {
      resolve(null);
      return;
    }
    const body = JSON.stringify(payload);
    const req = https.request(
      {
        hostname: "api.telegram.org",
        path: `/bot${tgToken}/${method}`,
        method: "POST",
        family: 4,
        timeout: 8000,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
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
    req.write(body);
    req.end();
  });
}

async function flushTelegramProgress(force = false) {
  if (!tgToken || !tgChatId) return;
  if (tgInFlight) {
    if (force) tgQueuedForce = true;
    return;
  }
  const now = Date.now();
  const minInterval = 1800;
  if (!force && now - lastTgPushAt < minInterval) {
    if (!tgPendingTimer) {
      tgPendingTimer = setTimeout(() => {
        tgPendingTimer = null;
        flushTelegramProgress(false).catch(() => {});
      }, minInterval - (now - lastTgPushAt));
    }
    return;
  }

  tgInFlight = true;
  lastTgPushAt = Date.now();
  try {
    const html = buildTelegramHtml();
    const replyMarkup = state.done
      ? {
          inline_keyboard: [
            [
              { text: "📊 Status", callback_data: "action:status" },
              { text: "🏠 Menu Utama", callback_data: "action:menu" },
            ],
          ],
        }
      : undefined;

    if (tgMessageId) {
      const edited = await telegramApiCall("editMessageText", {
        chat_id: tgChatId,
        message_id: tgMessageId,
        text: html,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
      if (!edited?.ok && edited?.error_code === 400 && !String(edited?.description || "").includes("not modified")) {
        const sent = await telegramApiCall("sendMessage", {
          chat_id: tgChatId,
          text: html,
          parse_mode: "HTML",
          disable_web_page_preview: true,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        });
        if (sent?.ok && sent?.result?.message_id) {
          tgMessageId = sent.result.message_id;
          state.telegramMessageId = tgMessageId;
          persistStatus();
        }
      }
    } else {
      const sent = await telegramApiCall("sendMessage", {
        chat_id: tgChatId,
        text: html,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
      if (sent?.ok && sent?.result?.message_id) {
        tgMessageId = sent.result.message_id;
        state.telegramMessageId = tgMessageId;
        persistStatus();
      }
    }
  } finally {
    tgInFlight = false;
    if (tgQueuedForce) {
      tgQueuedForce = false;
      await flushTelegramProgress(true);
    }
  }
}

function persistStatus() {
  state.updatedAt = Date.now();
  try {
    const tmp = `${statusFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, statusFile);
  } catch {
    try { fs.writeFileSync(statusFile, JSON.stringify(state, null, 2)); } catch {}
  }
}

function pushLog(line) {
  const cleaned = String(line || "").replace(/\x1b\[[0-9;]*m/g, "").replace(/\r?\n$/, "").trim();
  if (!cleaned) return;
  state.logTail.push(cleaned);
  if (state.logTail.length > tailLines) state.logTail = state.logTail.slice(-tailLines);
  try { fs.appendFileSync(logFile, `${cleaned}\n`); } catch {}
  persistStatus();
  flushTelegramProgress(false).catch(() => {});
}

function setStepStatus(stepId, status, percent, phaseName) {
  const step = state.steps.find((s) => s.id === stepId);
  if (step) step.status = status;
  if (typeof percent === "number") state.percent = percent;
  if (phaseName) state.phase = phaseName;
  persistStatus();
  flushTelegramProgress(true).catch(() => {});
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function runCommandAsync(cmd, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd || cwd,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      shell: Boolean(options.shell),
      env: { ...process.env, ...(options.env || {}) },
    });

    let stdoutAll = "";
    let stderrAll = "";

    child.stdout.on("data", (buf) => {
      const chunk = buf.toString();
      stdoutAll += chunk;
      chunk.split(/\r?\n/).forEach(pushLog);
    });

    child.stderr.on("data", (buf) => {
      const chunk = buf.toString();
      stderrAll += chunk;
      chunk.split(/\r?\n/).forEach(pushLog);
    });

    child.on("error", (err) => {
      pushLog(`[updater] spawn error (${cmd}): ${err.message}`);
      resolve({ code: -1, stdout: stdoutAll, stderr: err.message });
    });

    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout: stdoutAll, stderr: stderrAll });
    });
  });
}

function backupSqliteBeforeUpdate() {
  const candidates = [
    path.join(dataDir, "db", "data.sqlite"),
    path.join(dataDir, "data.sqlite"),
    path.join(os.homedir(), ".9router", "db", "data.sqlite"),
  ];
  for (const src of candidates) {
    if (fs.existsSync(src)) {
      const stamp = new Date().toISOString().replace(/[.:]/g, "-");
      const dst = path.join(updateDir, `backup-pre-update-${stamp}.sqlite`);
      fs.copyFileSync(src, dst);
      pushLog(`[updater] DB snapshot saved: ${path.basename(dst)}`);
      return true;
    }
  }
  pushLog("[updater] No local sqlite DB file found to snapshot, continuing");
  return false;
}

function isAppPortBusy() {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const done = (busy) => {
      socket.destroy();
      resolve(busy);
    };
    socket.setTimeout(400);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
    socket.connect(appPort, "127.0.0.1");
  });
}

function checkLocalHealth() {
  return new Promise((resolve) => {
    const req = http.get(
      `http://127.0.0.1:${appPort}/api/health`,
      { timeout: 2000 },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          resolve(res.statusCode === 200 && data.includes("ok"));
        });
      }
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

function compareVersions(a, b) {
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

function readLocalPackageVersion() {
  try {
    const pkgPath = path.join(cwd, "package.json");
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (parsed?.version) return String(parsed.version);
    }
  } catch {}
  return targetVersion || currentVersion || null;
}

async function waitForHealthyServer(timeoutMs = 75000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await checkLocalHealth();
    if (ok) return true;
    await sleep(1500);
  }
  return false;
}

async function runGitUpdateFlow() {
  setStepStatus("preflight", "active", 10, "preflight");
  pushLog(`[updater] Starting ${mode} update in ${cwd}`);
  try {
    backupSqliteBeforeUpdate();
  } catch (err) {
    pushLog(`[updater] Warning: DB backup skipped (${err.message})`);
  }

  let dirty = "";
  try {
    dirty = execSync("git status --porcelain --untracked-files=no", {
      cwd,
      encoding: "utf8",
      timeout: 5000,
    }).trim();
  } catch (err) {
    setStepStatus("preflight", "error", 10, "error");
    await finalize(false, 1, `Git preflight failed: ${err.message}`);
    return;
  }

  if (dirty) {
    setStepStatus("preflight", "error", 10, "error");
    await finalize(false, 1, "Working tree has uncommitted changes. Commit or stash changes first.");
    return;
  }

  let prevHead = "";
  try {
    prevHead = execSync("git rev-parse HEAD", { cwd, encoding: "utf8", timeout: 5000 }).trim();
  } catch {}

  setStepStatus("preflight", "done", 20, "downloading");
  setStepStatus("download", "active", 25, "downloading");
  pushLog("[updater] Fetching latest commits and tags from origin...");

  const fetchRes = await runCommandAsync("git", ["fetch", "--tags", "origin"]);
  if (fetchRes.code !== 0) {
    setStepStatus("download", "error", 25, "error");
    await finalize(false, fetchRes.code, "git fetch failed");
    return;
  }

  const pullRes = await runCommandAsync("git", ["pull", "--ff-only"]);
  if (pullRes.code !== 0) {
    setStepStatus("download", "error", 35, "error");
    await finalize(false, pullRes.code, "git pull --ff-only failed");
    return;
  }

  let newHead = prevHead;
  try {
    newHead = execSync("git rev-parse HEAD", { cwd, encoding: "utf8", timeout: 5000 }).trim();
  } catch {}

  state.resolvedVersion = readLocalPackageVersion();
  pushLog(`[updater] Source checked at ${newHead.slice(0, 7)} (v${state.resolvedVersion || "unknown"})`);
  setStepStatus("download", "done", 40, "installing");

  const alreadySameCommit = Boolean(prevHead && newHead && prevHead === newHead);
  const versionNotNewer = Boolean(
    state.resolvedVersion &&
    currentVersion &&
    compareVersions(state.resolvedVersion, currentVersion) <= 0
  );

  if (alreadySameCommit && versionNotNewer) {
    pushLog(`[updater] Already on latest version v${state.resolvedVersion} (${newHead.slice(0, 7)}) — skipping duplicate build & restart`);
    setStepStatus("install", "skipped", 65, "done");
    setStepStatus("build", "skipped", 80, "done");
    setStepStatus("restart", "skipped", 90, "done");
    setStepStatus("verify", "done", 100, "done");
    await finalize(true, 0, null);
    return;
  }

  setStepStatus("install", "active", 45, "installing");
  let depsChanged = !fs.existsSync(path.join(cwd, "node_modules"));
  if (!depsChanged && prevHead && newHead && prevHead !== newHead) {
    try {
      const diffFiles = execSync(`git diff --name-only ${prevHead} ${newHead}`, {
        cwd,
        encoding: "utf8",
        timeout: 5000,
      });
      if (/^package(-lock)?\.json$/m.test(diffFiles)) {
        depsChanged = true;
      }
    } catch {
      depsChanged = true;
    }
  }

  if (depsChanged) {
    pushLog("[updater] Installing updated npm dependencies...");
    const isWin = process.platform === "win32";
    const installRes = await runCommandAsync(isWin ? "npm.cmd" : "npm", ["install", "--no-audit", "--no-fund"], {
      shell: isWin,
    });
    if (installRes.code !== 0) {
      setStepStatus("install", "error", 50, "error");
      await finalize(false, installRes.code, "npm install failed");
      return;
    }
    setStepStatus("install", "done", 58, "building");
  } else {
    pushLog("[updater] Dependencies unchanged, skipping npm install");
    setStepStatus("install", "skipped", 58, "building");
  }

  setStepStatus("build", "active", 62, "building");
  pushLog("[updater] Running production build (npm run build)...");
  const isWin = process.platform === "win32";
  const buildRes = await runCommandAsync(isWin ? "npm.cmd" : "npm", ["run", "build"], {
    shell: isWin,
  });
  if (buildRes.code !== 0) {
    setStepStatus("build", "error", 70, "error");
    await finalize(false, buildRes.code, "Production build failed");
    return;
  }
  setStepStatus("build", "done", 82, "restarting");

  setStepStatus("restart", "active", 86, "restarting");
  if (mode === "git-pm2") {
    pushLog(`[updater] Restarting PM2 service "${pm2Name}"...`);
    const pm2Cmd = isWin ? "pm2.cmd" : "pm2";
    const restartRes = await runCommandAsync(pm2Cmd, ["restart", pm2Name, "--update-env"], {
      shell: isWin,
    });
    if (restartRes.code !== 0) {
      setStepStatus("restart", "error", 88, "error");
      await finalize(false, restartRes.code, `pm2 restart ${pm2Name} failed`);
      return;
    }
  } else {
    pushLog("[updater] Build finished; manual process restart required for non-PM2 git source");
  }
  setStepStatus("restart", "done", 92, "verifying");

  setStepStatus("verify", "active", 95, "verifying");
  pushLog(`[updater] Waiting for http://127.0.0.1:${appPort}/api/health...`);
  await sleep(2000);
  const healthy = await waitForHealthyServer(75000);
  if (!healthy) {
    setStepStatus("verify", "error", 95, "error");
    await finalize(false, 1, `Server did not pass health check on port ${appPort} within 75s`);
    return;
  }

  state.resolvedVersion = readLocalPackageVersion();
  setStepStatus("verify", "done", 100, "done");
  pushLog(`[updater] JakyRouter v${state.resolvedVersion || targetVersion} is online and healthy!`);
  await finalize(true, 0, null);
}

async function waitForAppExit() {
  setStepStatus("wait", "active", 22, "waitingForExit");
  pushLog(`[updater] Waiting for app to exit (min ${Math.round(waitMinMs / 1000)}s)...`);
  await sleep(waitMinMs);

  const deadline = Date.now() + Math.max(0, waitMaxMs - waitMinMs);
  while (Date.now() < deadline) {
    const busy = await isAppPortBusy();
    if (!busy) {
      pushLog(`[updater] Port :${appPort} is free, proceeding`);
      setStepStatus("wait", "done", 35, "installing");
      return;
    }
    await sleep(waitCheckMs);
  }
  pushLog("[updater] Timeout waiting for app exit, proceeding anyway");
  setStepStatus("wait", "done", 35, "installing");
}

function relaunchCliApp() {
  if (process.env.UPDATER_RELAUNCH !== "1") return;
  const cmd = process.env.UPDATER_RELAUNCH_CMD;
  if (!cmd) return;
  let args = [];
  try { args = JSON.parse(process.env.UPDATER_RELAUNCH_ARGS || "[]"); } catch {}
  const isWin = process.platform === "win32";
  try {
    const child = spawn(cmd, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      shell: isWin,
      env: { ...process.env, UPDATER_RELAUNCH: "", UPDATER_RELAUNCH_CMD: "", UPDATER_RELAUNCH_ARGS: "" },
    });
    child.unref();
    pushLog(`[updater] Relaunched: ${cmd} ${args.join(" ")} (pid=${child.pid})`);
  } catch (e) {
    pushLog(`[updater] Relaunch failed: ${e.message}`);
  }
}

async function runNpmGlobalFlow() {
  setStepStatus("preflight", "active", 10, "preflight");
  try {
    backupSqliteBeforeUpdate();
  } catch (err) {
    pushLog(`[updater] Warning: DB backup skipped (${err.message})`);
  }
  setStepStatus("preflight", "done", 18, "waitingForExit");

  await waitForAppExit();

  setStepStatus("install", "active", 45, "installing");
  const isWin = process.platform === "win32";
  const npmCmd = isWin ? "npm.cmd" : "npm";
  let lastCode = 1;

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    state.attempt = attempt;
    pushLog(`[updater] Attempt ${attempt}/${maxRetries}: npm i -g ${packageName}@latest --prefer-online`);
    const res = await runCommandAsync(npmCmd, ["i", "-g", `${packageName}@latest`, "--prefer-online"], {
      shell: isWin,
    });
    lastCode = res.code;
    if (res.code === 0) break;
    if (attempt < maxRetries) {
      pushLog(`[updater] Retrying in ${Math.round(retryDelayMs / 1000)}s...`);
      await sleep(retryDelayMs);
    }
  }

  if (lastCode !== 0) {
    setStepStatus("install", "error", 60, "error");
    await finalize(false, lastCode, `npm install failed after ${maxRetries} attempts`);
    return;
  }

  setStepStatus("install", "done", 78, "restarting");
  setStepStatus("restart", "active", 85, "restarting");
  relaunchCliApp();
  setStepStatus("restart", "done", 92, "verifying");

  setStepStatus("verify", "active", 95, "verifying");
  await sleep(2500);
  const healthy = await waitForHealthyServer(60000);
  if (!healthy) {
    setStepStatus("verify", "error", 95, "error");
    await finalize(false, 1, `Relaunched app did not respond on port ${appPort} within 60s`);
    return;
  }

  state.resolvedVersion = targetVersion || readLocalPackageVersion();
  setStepStatus("verify", "done", 100, "done");
  pushLog(`[updater] ${packageName}@${state.resolvedVersion || "latest"} is online!`);
  await finalize(true, 0, null);
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/update/status" || req.url === "/") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(state));
    return;
  }
  res.statusCode = 404;
  res.end("not found");
});

server.on("error", () => {});

async function finalize(success, exitCode, error) {
  state.done = true;
  state.success = success;
  state.exitCode = exitCode;
  state.error = error;
  state.finishedAt = Date.now();
  state.phase = success ? "done" : "error";
  if (success) state.percent = 100;
  persistStatus();
  await flushTelegramProgress(true);
  setTimeout(() => {
    try { server.close(); } catch {}
    process.exit(success ? 0 : 1);
  }, lingerMs);
}

async function main() {
  persistStatus();
  await flushTelegramProgress(true);

  if (mode === "git-pm2" || mode === "git-source") {
    await runGitUpdateFlow();
  } else {
    await runNpmGlobalFlow();
  }
}

let mainStarted = false;
function startMainOnce() {
  if (mainStarted) return;
  mainStarted = true;
  main().catch((err) => {
    finalize(false, 1, err?.message || "Unexpected updater error").catch(() => process.exit(1));
  });
}

server.listen(port, "127.0.0.1", startMainOnce);
server.on("error", startMainOnce);
