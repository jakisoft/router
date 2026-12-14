import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { readWorkspaceFile, sanitizeSessionId } from "@/lib/agentWorkspace";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
    const filePath = searchParams.get("path") || "";
    const download = searchParams.get("download") === "1";
    const asJson = searchParams.get("format") === "json";
    if (!filePath) {
      return NextResponse.json({ error: "Missing path parameter" }, { status: 400 });
    }

    const entry = readWorkspaceFile(sessionId, filePath);

    if (asJson) {
      return NextResponse.json({
        name: entry.name,
        path: entry.path,
        ext: entry.ext,
        size: entry.size,
        kind: entry.kind,
        mimeType: entry.mimeType,
        text: entry.text,
        url: entry.url,
        downloadUrl: entry.downloadUrl,
      });
    }

    const total = entry.buffer.length;
    const rangeHeader = request.headers.get("range");
    const disposition = download
      ? `attachment; filename="${entry.name.replace(/"/g, "")}"`
      : `inline; filename="${entry.name.replace(/"/g, "")}"`;

    if (rangeHeader && !download) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
        if (start <= end && start < total) {
          const chunk = entry.buffer.subarray(start, end + 1);
          return new NextResponse(chunk, {
            status: 206,
            headers: {
              "Content-Type": entry.mimeType,
              "Content-Range": `bytes ${start}-${end}/${total}`,
              "Accept-Ranges": "bytes",
              "Content-Length": String(chunk.length),
              "Content-Disposition": disposition,
              "Cache-Control": "no-store",
            },
          });
        }
      }
    }

    return new NextResponse(entry.buffer, {
      status: 200,
      headers: {
        "Content-Type": entry.mimeType,
        "Content-Length": String(total),
        "Accept-Ranges": "bytes",
        "Content-Disposition": disposition,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "File not found" }, { status: 404 });
  }
}
