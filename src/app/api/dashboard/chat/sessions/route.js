import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { listChatSessions, saveChatSession, createUuidV4 } from "@/lib/chatSessionsStore";
import { getActiveRunForSession } from "@/lib/chatJobRunner";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const sessions = listChatSessions().map((s) => {
    const active = getActiveRunForSession(s.id);
    return {
      ...s,
      isRunning: Boolean(active),
      activeRunId: active?.runId || null,
      hasPendingApproval: Boolean(active?.pendingApproval),
      hasPendingQuestion: Boolean(active?.pendingQuestion),
      hasPendingPlanApproval: Boolean(active?.pendingPlanApproval),
      turnCount: active?.turnCount || 0,
    };
  });
  return NextResponse.json({ sessions });
}

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json().catch(() => ({}));
    const created = saveChatSession({
      id: body?.id || createUuidV4(),
      title: body?.title || "New chat",
      mode: body?.mode || "chat",
      providerId: body?.providerId || "",
      providerName: body?.providerName || "",
      modelId: body?.modelId || "",
      modelName: body?.modelName || "",
      compareModelId: body?.compareModelId || "",
      planMode: Boolean(body?.planMode),
      thinkingEffort: body?.thinkingEffort || "auto",
      plan: Array.isArray(body?.plan) ? body.plan : [],
      messages: Array.isArray(body?.messages) ? body.messages : [],
    });
    return NextResponse.json({ session: created });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to create session" }, { status: 400 });
  }
}
