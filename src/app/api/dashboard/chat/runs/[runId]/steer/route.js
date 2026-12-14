import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { steerChatRun } from "@/lib/chatJobRunner";

export async function POST(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { runId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const res = steerChatRun(runId, body?.text);
  return NextResponse.json(res, { status: res.ok ? 200 : 404 });
}
