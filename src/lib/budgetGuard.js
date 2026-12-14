import { getAdapter } from "@/lib/db/driver";

let cachedSpend = { at: 0, today: 0, month: 0 };
const alertedKeys = globalThis.__jaky_budget_alerts || (globalThis.__jaky_budget_alerts = new Set());

async function getSpendCached() {
  const now = Date.now();
  if (now - cachedSpend.at < 15000) return cachedSpend;
  try {
    const db = await getAdapter();
    const todayIso = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
    const monthIso = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const t = db.prepare("SELECT COALESCE(SUM(cost), 0) AS total FROM usageHistory WHERE timestamp >= ?").get(todayIso);
    const m = db.prepare("SELECT COALESCE(SUM(cost), 0) AS total FROM usageHistory WHERE timestamp >= ?").get(monthIso);
    cachedSpend = { at: now, today: Number(t?.total || 0), month: Number(m?.total || 0) };
  } catch {}
  return cachedSpend;
}

function dispatchTelegramAlertOnce(key, message) {
  if (alertedKeys.has(key)) return;
  alertedKeys.add(key);
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_OWNER_ID;
  if (!token || !chatId) return;
  fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: String(chatId), text: message }),
  }).catch(() => {});
}

export async function checkGlobalBudget(settings) {
  const cfg = settings?.globalBudget;
  if (!cfg || cfg.enabled !== true) return { allowed: true };
  const dailyCap = Number(cfg.dailyUsd || 0);
  const monthlyCap = Number(cfg.monthlyUsd || 0);
  if (dailyCap <= 0 && monthlyCap <= 0) return { allowed: true };

  const spend = await getSpendCached();
  const alertPct = Number(cfg.alertPercent || 80);
  const dayKey = new Date().toISOString().slice(0, 10);
  const monthKey = dayKey.slice(0, 7);

  if (dailyCap > 0) {
    const pct = (spend.today / dailyCap) * 100;
    if (cfg.telegramAlerts !== false && pct >= alertPct && pct < 100) {
      dispatchTelegramAlertOnce(`daily-warn-${dayKey}`, `JakyRouter Budget Alert: Daily spend reached $${spend.today.toFixed(2)} / $${dailyCap.toFixed(2)} (${pct.toFixed(0)}%).`);
    }
    if (spend.today >= dailyCap) {
      if (cfg.telegramAlerts !== false) {
        dispatchTelegramAlertOnce(`daily-cap-${dayKey}`, `JakyRouter Budget Limit: Daily budget $${dailyCap.toFixed(2)} exceeded ($${spend.today.toFixed(2)}).`);
      }
      if (cfg.hardCap) {
        return { allowed: false, reason: `Global daily budget cap ($${dailyCap.toFixed(2)}) reached` };
      }
    }
  }

  if (monthlyCap > 0) {
    const pct = (spend.month / monthlyCap) * 100;
    if (cfg.telegramAlerts !== false && pct >= alertPct && pct < 100) {
      dispatchTelegramAlertOnce(`month-warn-${monthKey}`, `JakyRouter Budget Alert: Monthly spend reached $${spend.month.toFixed(2)} / $${monthlyCap.toFixed(2)} (${pct.toFixed(0)}%).`);
    }
    if (spend.month >= monthlyCap) {
      if (cfg.telegramAlerts !== false) {
        dispatchTelegramAlertOnce(`month-cap-${monthKey}`, `JakyRouter Budget Limit: Monthly budget $${monthlyCap.toFixed(2)} exceeded ($${spend.month.toFixed(2)}).`);
      }
      if (cfg.hardCap) {
        return { allowed: false, reason: `Global monthly budget cap ($${monthlyCap.toFixed(2)}) reached` };
      }
    }
  }

  return { allowed: true };
}
