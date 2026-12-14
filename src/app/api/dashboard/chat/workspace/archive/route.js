import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { buildWorkspaceZipBuffer, sanitizeSessionId } from "@/lib/agentWorkspace";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
    const pathsParam = searchParams.get("paths") || "";
    const filterPaths = pathsParam ? pathsParam.split(",").map((p) => p.trim()).filter(Boolean) : null;
    const { buffer, count } = buildWorkspaceZipBuffer(sessionId, filterPaths);
    if (count === 0) {
      return NextResponse.json({ error: "Workspace has no files to archive" }, { status: 404 });
    }
    const shortId = sessionId.slice(0, 8);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": String(buffer.length),
        "Content-Disposition": `attachment; filename="workspace-${shortId}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to create archive" }, { status: 500 });
  }
}
