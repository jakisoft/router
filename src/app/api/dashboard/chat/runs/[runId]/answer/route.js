import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { answerRunQuestion } from "@/lib/chatJobRunner";

export async function POST(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { runId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const res = answerRunQuestion(runId, body?.answers, Boolean(body?.skipped));
  return NextResponse.json(res, { status: res.ok ? 200 : 404 });
}
