import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { readWorkspaceFile, sanitizeSessionId } from "@/lib/agentWorkspace";

export async function GET(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const sessionId = sanitizeSessionId(params?.sessionId);
  const slugParts = Array.isArray(params?.slug) ? params.slug : [];
  const relPath = slugParts.length > 0 ? slugParts.join("/") : "index.html";

  try {
    const entry = readWorkspaceFile(sessionId, relPath);
    return new NextResponse(entry.buffer, {
      status: 200,
      headers: {
        "Content-Type": entry.mimeType,
        "Content-Length": String(entry.buffer.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Workspace file not found" }, { status: 404 });
  }
}
