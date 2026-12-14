import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { extractRequestIp } from "@/lib/ipSecurity";
import { startChatRun } from "@/lib/chatJobRunner";

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();
    if (!body?.model?.requestModel && !body?.model?.id) {
      return NextResponse.json({ error: "Model is required" }, { status: 400 });
    }
    const baseMessages = Array.isArray(body?.baseMessages) ? body.baseMessages : [];
    if (baseMessages.length === 0) {
      return NextResponse.json({ error: "Messages are required" }, { status: 400 });
    }
    const started = startChatRun({
      sessionId: body.sessionId,
      sessionMeta: body.sessionMeta,
      baseMessages,
      mode: body.mode || "chat",
      model: body.model,
      compareModel: body.compareModel || null,
      tools: Array.isArray(body.tools) ? body.tools : [],
      sampling: body.sampling || {},
      planMode: Boolean(body.planMode),
      thinkingEffort: body.thinkingEffort || "auto",
      autoApproveAll: Boolean(body.autoApproveAll),
      alwaysAllowedTools: body.alwaysAllowedTools || {},
      ip: extractRequestIp(request),
    });
    return NextResponse.json(started);
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to start chat run" }, { status: 500 });
  }
}
