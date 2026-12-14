import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import {
  listWorkspaceEntries,
  createWorkspaceFolder,
  writeWorkspaceFile,
  copyOrMoveWorkspacePath,
  deleteWorkspaceFile,
  buildWorkspaceZipBuffer,
  unarchiveWorkspaceFile,
  sanitizeSessionId,
} from "@/lib/agentWorkspace";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = sanitizeSessionId(searchParams.get("sessionId"));
    const { files, folders } = listWorkspaceEntries(sessionId);
    return NextResponse.json({ sessionId, files, folders });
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
      const folderPrefix = String(formData.get("folder") || "").trim().replace(/^\/+|\/+$/g, "");
      if (!file || typeof file === "string") {
        return NextResponse.json({ error: "Missing file" }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const baseName = String(customPath || file.name || "upload.txt").replace(/^\/+/, "");
      const targetPath = folderPrefix && !baseName.startsWith(`${folderPrefix}/`) ? `${folderPrefix}/${baseName}` : baseName;
      const saved = writeWorkspaceFile(sessionId, targetPath, buffer);
      return NextResponse.json({ ok: true, file: saved });
    }

    const body = await request.json();
    const sessionId = sanitizeSessionId(body?.sessionId);
    const action = String(body?.action || "write").trim().toLowerCase();

    if (action === "mkdir") {
      const rawPaths = Array.isArray(body?.paths)
        ? body.paths
        : String(body?.path || "").split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      if (rawPaths.length === 0) {
        return NextResponse.json({ error: "Missing folder path" }, { status: 400 });
      }
      const created = [];
      for (const p of rawPaths) {
        const res = createWorkspaceFolder(sessionId, p);
        created.push(res.folder);
      }
      return NextResponse.json({ ok: true, folders: created });
    }

    if (action === "archive") {
      const paths = Array.isArray(body?.paths) ? body.paths : body?.path ? [String(body.path)] : null;
      const rawName = String(body?.filename || `archive_${Date.now()}.zip`).trim();
      const zipName = rawName.toLowerCase().endsWith(".zip") ? rawName : `${rawName}.zip`;
      const { buffer, count } = buildWorkspaceZipBuffer(sessionId, paths);
      if (count === 0) {
        return NextResponse.json({ error: "No matching files to archive" }, { status: 400 });
      }
      const saved = writeWorkspaceFile(sessionId, zipName, buffer);
      return NextResponse.json({ ok: true, file: saved, count });
    }

    if (action === "unarchive") {
      const archivePath = String(body?.path || "").trim();
      const targetDir = String(body?.targetDir || "").trim();
      if (!archivePath) {
        return NextResponse.json({ error: "Missing archive path" }, { status: 400 });
      }
      const res = unarchiveWorkspaceFile(sessionId, archivePath, targetDir);
      return NextResponse.json({ ok: true, ...res });
    }

    const filePath = String(body?.path || "").trim();
    const content = body?.content ?? "";
    if (!filePath) {
      return NextResponse.json({ error: "Missing file path" }, { status: 400 });
    }
    const saved = writeWorkspaceFile(sessionId, filePath, String(content));
    return NextResponse.json({ ok: true, file: saved });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Workspace operation failed" }, { status: 400 });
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
    const result = copyOrMoveWorkspacePath(sessionId, fromPath, toPath, copy);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to update path" }, { status: 400 });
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
    const targetPath = searchParams.get("path") || "";
    if (!targetPath) {
      return NextResponse.json({ error: "Missing path parameter" }, { status: 400 });
    }
    const result = deleteWorkspaceFile(sessionId, targetPath);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to delete path" }, { status: 400 });
  }
}
