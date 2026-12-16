import { NextResponse } from "next/server";
import { checkLatestVersion } from "@/lib/versionService";
import { startAutoUpdate } from "@/lib/appUpdater";

export async function POST(request) {
  let body = {};
  try {
    body = await request.json();
  } catch {}

  const versionInfo = await checkLatestVersion({ force: true });
  const targetVersion = typeof body?.targetVersion === "string" && body.targetVersion.trim()
    ? body.targetVersion.trim()
    : versionInfo.latestVersion || "";

  if (!versionInfo.hasUpdate) {
    return NextResponse.json(
      {
        success: false,
        upToDate: true,
        message: `JakyRouter is already on the latest version (v${versionInfo.currentVersion}).`,
        currentVersion: versionInfo.currentVersion,
        latestVersion: versionInfo.latestVersion,
      },
      { status: 409 }
    );
  }

  const result = await startAutoUpdate({
    triggeredBy: "web",
    targetVersion,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        success: false,
        message: result.error,
        deployMode: result.deployMode,
        manualCmd: result.manualCmd,
      },
      { status: result.statusCode || 400 }
    );
  }

  return NextResponse.json({
    success: true,
    alreadyRunning: result.alreadyRunning,
    message: result.alreadyRunning
      ? "Update is already in progress."
      : "Auto-update started. Tracking live progress...",
    status: result.status,
  });
}
