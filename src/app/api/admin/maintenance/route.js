import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { getAdapter } from "@/lib/db/driver";
import { exportDb, getSettings, updateSettings } from "@/lib/localDb";
import { listAgentSkills, getAgentSkill } from "@/lib/agentSkills";
import { listMemories } from "@/lib/agentMemory";
import { recordAdminAudit } from "@/lib/adminAudit";
import { extractRequestIp } from "@/lib/ipSecurity";
import { DATA_DIR } from "@/lib/dataDir";

const DB_FILE = path.join(DATA_DIR, "db", "data.sqlite");

async function getDbMetrics() {
  let dbSizeBytes = 0;
  try {
    if (fs.existsSync(DB_FILE)) dbSizeBytes = fs.statSync(DB_FILE).size;
  } catch {}
  const counts = {};
  try {
    const db = await getAdapter();
    for (const tbl of ["usageHistory", "requestDetails", "ipRequestLogs", "blockedIps", "providerConnections", "apiKeys"]) {
      try {
        const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`).get();
        counts[tbl] = Number(row?.cnt || 0);
      } catch {
        counts[tbl] = 0;
      }
    }
  } catch {}
  return { dbSizeBytes, dbFile: DB_FILE, counts };
}

async function sendTelegramNotice(text, fileBuffer = null, fileName = "") {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_OWNER_ID;
  if (!token || !chatId) {
    return { sent: false, reason: "Telegram bot token or owner ID not configured" };
  }
  try {
    if (fileBuffer && fileName) {
      const fd = new FormData();
      fd.append("chat_id", String(chatId));
      fd.append("caption", text.slice(0, 900));
      fd.append("document", new Blob([fileBuffer], { type: "application/json" }), fileName);
      const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: "POST", body: fd });
      return { sent: res.ok, status: res.status };
    }
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: String(chatId), text, parse_mode: "Markdown" }),
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    return { sent: false, reason: err?.message || "Telegram request failed" };
  }
}

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const [metrics, settings] = await Promise.all([
      getDbMetrics(),
      getSettings().catch(() => ({})),
    ]);
    return NextResponse.json({
      ...metrics,
      retentionDays: Number(settings?.logRetentionDays || 30),
      globalBudget: settings?.globalBudget || {
        enabled: false,
        dailyUsd: 0,
        monthlyUsd: 0,
        alertPercent: 80,
        hardCap: false,
        telegramAlerts: true,
      },
      telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_OWNER_ID),
    });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to load maintenance info" }, { status: 500 });
  }
}

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const ip = extractRequestIp(request);

  try {
    const body = await request.json();
    const action = String(body?.action || "").trim();

    if (action === "prune") {
      const days = Math.min(365, Math.max(1, Number(body?.days || 30)));
      const cutoffIso = new Date(Date.now() - days * 86400 * 1000).toISOString();
      const db = await getAdapter();
      const deleted = {};
      for (const [tbl, col] of [
        ["ipRequestLogs", "timestamp"],
        ["usageHistory", "timestamp"],
        ["requestDetails", "timestamp"],
      ]) {
        try {
          const info = db.prepare(`DELETE FROM ${tbl} WHERE ${col} < ?`).run(cutoffIso);
          deleted[tbl] = Number(info?.changes || 0);
        } catch {
          deleted[tbl] = 0;
        }
      }
      if (body?.vacuum !== false) {
        try { db.exec("VACUUM"); } catch {}
      }
      await updateSettings({ logRetentionDays: days }).catch(() => {});
      recordAdminAudit({
        category: "maintenance",
        action: "db_prune_vacuum",
        detail: `Pruned logs older than ${days}d (${JSON.stringify(deleted)})`,
        ip,
      });
      const metrics = await getDbMetrics();
      return NextResponse.json({ ok: true, days, deleted, ...metrics });
    }

    if (action === "save_budget") {
      const nextBudget = {
        enabled: Boolean(body?.globalBudget?.enabled),
        dailyUsd: Math.max(0, Number(body?.globalBudget?.dailyUsd || 0)),
        monthlyUsd: Math.max(0, Number(body?.globalBudget?.monthlyUsd || 0)),
        alertPercent: Math.min(99, Math.max(10, Number(body?.globalBudget?.alertPercent || 80))),
        hardCap: Boolean(body?.globalBudget?.hardCap),
        telegramAlerts: body?.globalBudget?.telegramAlerts !== false,
      };
      await updateSettings({ globalBudget: nextBudget });
      recordAdminAudit({
        category: "settings",
        action: "update_global_budget",
        detail: `enabled=${nextBudget.enabled}, daily=$${nextBudget.dailyUsd}, monthly=$${nextBudget.monthlyUsd}, hardCap=${nextBudget.hardCap}`,
        ip,
      });
      return NextResponse.json({ ok: true, globalBudget: nextBudget });
    }

    if (action === "snapshot" || action === "telegram_backup") {
      const dbPayload = await exportDb();
      const customSkills = listAgentSkills()
        .filter((s) => !s.builtin)
        .map((s) => {
          try { return getAgentSkill(s.slug); } catch { return s; }
        });
      const snapshot = {
        version: "jakyrouter-snapshot-1",
        exportedAt: new Date().toISOString(),
        database: dbPayload,
        agentSkills: customSkills,
        agentMemories: listMemories(),
      };
      const jsonStr = JSON.stringify(snapshot, null, 2);

      if (action === "telegram_backup") {
        const fileName = `jakyrouter-backup-${new Date().toISOString().slice(0, 10)}.json`;
        const tg = await sendTelegramNotice(
          `JakyRouter Snapshot Backup (${new Date().toLocaleString()})`,
          Buffer.from(jsonStr, "utf8"),
          fileName
        );
        recordAdminAudit({
          category: "maintenance",
          action: "telegram_backup",
          detail: tg.sent ? `Sent ${fileName} to Telegram` : `Telegram failed: ${tg.reason || tg.status}`,
          ip,
          status: tg.sent ? "ok" : "error",
        });
        return NextResponse.json({ ok: tg.sent, ...tg });
      }

      recordAdminAudit({
        category: "maintenance",
        action: "snapshot_export",
        detail: `Exported full snapshot (${Math.round(jsonStr.length / 1024)} KB)`,
        ip,
      });
      return new NextResponse(jsonStr, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="jakyrouter-snapshot-${new Date().toISOString().slice(0, 10)}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Maintenance action failed" }, { status: 500 });
  }
}
