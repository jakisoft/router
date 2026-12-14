import { NextResponse } from "next/server";
import { readWorkspaceFile, sanitizeSessionId } from "@/lib/agentWorkspace";

export async function GET(request) {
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

    const disposition = download
      ? `attachment; filename="${entry.name.replace(/"/g, "")}"`
      : `inline; filename="${entry.name.replace(/"/g, "")}"`;

    return new NextResponse(entry.buffer, {
      status: 200,
      headers: {
        "Content-Type": entry.mimeType,
        "Content-Disposition": disposition,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "File not found" }, { status: 404 });
  }
}
