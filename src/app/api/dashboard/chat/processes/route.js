import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { listBackgroundProcesses, stopBackgroundProcess } from "@/lib/agentToolExecutor";
import { sanitizeSessionId } from "@/lib/agentWorkspace";

const SELF_PORTS = new Set([20127, 20128]);

function extractDetectedPorts(processes = []) {
  const found = new Map();
  const patterns = [
    /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{4,5})/gi,
    /(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{4,5})/gi,
    /(?:--port|-p|port\s*[=:]?\s*|http\.server\s+)(\d{4,5})/gi,
  ];
  for (const proc of processes) {
    if (proc.status !== "running") continue;
    const hay = `${proc.command || ""}\n${proc.outputTail || ""}`;
    for (const re of patterns) {
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(hay)) !== null) {
        const port = Number.parseInt(m[1], 10);
        if (port >= 1024 && port <= 65535 && !SELF_PORTS.has(port) && !found.has(port)) {
          found.set(port, {
            port,
            processId: proc.processId,
            command: proc.command,
            proxyUrl: `/api/dashboard/chat/preview-proxy/${port}/`,
          });
        }
      }
    }
  }
  return Array.from(found.values());
}

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
  const includeTail = searchParams.get("tail") === "1";
  const processes = listBackgroundProcesses(sessionId, true);
  const detectedPorts = extractDetectedPorts(processes);
  const out = includeTail ? processes : processes.map(({ outputTail, ...rest }) => rest);
  return NextResponse.json({ sessionId, processes: out, detectedPorts });
}

export async function DELETE(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
  const processId = searchParams.get("processId") || "";
  if (!processId) {
    return NextResponse.json({ error: "Missing processId" }, { status: 400 });
  }
  const res = stopBackgroundProcess(sessionId, processId);
  if (res?.error) {
    return NextResponse.json({ error: res.error }, { status: 404 });
  }
  return NextResponse.json({ ok: true, ...res });
}
