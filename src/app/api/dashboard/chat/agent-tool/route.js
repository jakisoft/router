import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { extractRequestIp } from "@/lib/ipSecurity";
import { executeAgentTool } from "@/lib/agentToolExecutor";

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();
    const out = await executeAgentTool({
      name: body?.name,
      arguments: body?.arguments,
      sessionId: body?.sessionId,
      ip: extractRequestIp(request),
    });
    return NextResponse.json(out);
  } catch (error) {
    const status = String(error?.message || "").startsWith("Unknown tool") ? 400 : 500;
    return NextResponse.json(
      { ok: false, error: error?.message || "Tool execution failed" },
      { status }
    );
  }
}
