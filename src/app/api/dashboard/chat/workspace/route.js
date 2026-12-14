import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import {
  listWorkspaceFiles,
  readWorkspaceFile,
  writeWorkspaceFile,
  deleteWorkspaceFile,
  sanitizeSessionId,
} from "@/lib/agentWorkspace";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
    const files = listWorkspaceFiles(sessionId);
    return NextResponse.json({ sessionId, files });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to list files" }, { status: 400 });
  }
}

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const sessionId = sanitizeSessionId(formData.get("sessionId"));
      const file = formData.get("file");
      const customPath = formData.get("path");
      if (!file || typeof file === "string") {
        return NextResponse.json({ error: "Missing file" }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const targetPath = String(customPath || file.name || "upload.txt");
      const saved = writeWorkspaceFile(sessionId, targetPath, buffer);
      return NextResponse.json({ ok: true, file: saved });
    }

    const body = await request.json();
    const sessionId = sanitizeSessionId(body?.sessionId);
    const filePath = String(body?.path || "").trim();
    const content = body?.content ?? "";
    if (!filePath) {
      return NextResponse.json({ error: "Missing file path" }, { status: 400 });
    }
    const saved = writeWorkspaceFile(sessionId, filePath, String(content));
    return NextResponse.json({ ok: true, file: saved });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to write file" }, { status: 400 });
  }
}

export async function PATCH(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();
    const sessionId = sanitizeSessionId(body?.sessionId);
    const fromPath = String(body?.from || "").trim();
    const toPath = String(body?.to || "").trim();
    const copy = Boolean(body?.copy);
    if (!fromPath || !toPath) {
      return NextResponse.json({ error: "Missing from or to path" }, { status: 400 });
    }
    const entry = readWorkspaceFile(sessionId, fromPath);
    const saved = writeWorkspaceFile(sessionId, toPath, entry.buffer);
    if (!copy && entry.path !== saved.path) {
      deleteWorkspaceFile(sessionId, entry.path);
    }
    return NextResponse.json({ ok: true, file: saved });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to rename file" }, { status: 400 });
  }
}

export async function DELETE(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
    const pathsParam = searchParams.get("paths") || "";
    if (pathsParam) {
      const list = pathsParam.split(",").map((p) => p.trim()).filter(Boolean);
      const deleted = [];
      for (const p of list) {
        try {
          deleteWorkspaceFile(sessionId, p);
          deleted.push(p);
        } catch {}
      }
      return NextResponse.json({ ok: true, deleted });
    }
    const filePath = searchParams.get("path") || "";
    if (!filePath) {
      return NextResponse.json({ error: "Missing path parameter" }, { status: 400 });
    }
    const result = deleteWorkspaceFile(sessionId, filePath);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to delete file" }, { status: 400 });
  }
}
