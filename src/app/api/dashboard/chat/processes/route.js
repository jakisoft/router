import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import {
  discoverSessionListeningPorts,
  listBackgroundProcesses,
  stopBackgroundProcess,
} from "@/lib/agentToolExecutor";
import { sanitizeSessionId } from "@/lib/agentWorkspace";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
  const includeTail = searchParams.get("tail") === "1";
  const processes = listBackgroundProcesses(sessionId, true);
  const detectedPorts = discoverSessionListeningPorts(sessionId);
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
