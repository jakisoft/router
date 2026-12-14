import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { getChatSession, saveChatSession, deleteChatSession, isValidUuidV4 } from "@/lib/chatSessionsStore";
import { getActiveRunForSession, serializeRunSnapshot, stopSessionActiveRun } from "@/lib/chatJobRunner";
import { stopAllSessionProcesses } from "@/lib/agentToolExecutor";
import { deleteSessionWorkspace } from "@/lib/agentWorkspace";

export async function GET(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  if (!isValidUuidV4(id)) {
    return NextResponse.json({ error: "Invalid UUIDv4 session ID" }, { status: 400 });
  }
  const session = getChatSession(id);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const active = getActiveRunForSession(id);
  return NextResponse.json({
    session,
    activeRun: serializeRunSnapshot(active),
  });
}

export async function PATCH(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  if (!isValidUuidV4(id)) {
    return NextResponse.json({ error: "Invalid UUIDv4 session ID" }, { status: 400 });
  }
  const existing = getChatSession(id);
  if (!existing) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }
  const body = await request.json().catch(() => ({}));
  const updated = saveChatSession({
    ...existing,
    ...(body?.title !== undefined ? { title: String(body.title).trim() || existing.title } : {}),
    ...(body?.mode !== undefined ? { mode: body.mode } : {}),
    ...(body?.providerId !== undefined ? { providerId: body.providerId } : {}),
    ...(body?.providerName !== undefined ? { providerName: body.providerName } : {}),
    ...(body?.modelId !== undefined ? { modelId: body.modelId } : {}),
    ...(body?.modelName !== undefined ? { modelName: body.modelName } : {}),
    ...(body?.compareModelId !== undefined ? { compareModelId: body.compareModelId } : {}),
    ...(body?.planMode !== undefined ? { planMode: Boolean(body.planMode) } : {}),
    ...(body?.thinkingEffort !== undefined ? { thinkingEffort: body.thinkingEffort } : {}),
    ...(Array.isArray(body?.plan) ? { plan: body.plan } : {}),
    ...(Array.isArray(body?.messages) ? { messages: body.messages } : {}),
    updatedAt: new Date().toISOString(),
  });
  return NextResponse.json({ session: updated });
}

export async function DELETE(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  if (!isValidUuidV4(id)) {
    return NextResponse.json({ error: "Invalid UUIDv4 session ID" }, { status: 400 });
  }
  stopSessionActiveRun(id);
  const stoppedProcesses = stopAllSessionProcesses(id);
  deleteSessionWorkspace(id);
  deleteChatSession(id);
  return NextResponse.json({ ok: true, deleted: id, stoppedProcesses, workspaceCleaned: true });
}
