import { NextResponse } from "next/server";
import { getUpdateStatus } from "@/lib/appUpdater";
import { detectDeploymentInfo } from "@/lib/versionService";
import { APP_CONFIG } from "@/shared/constants/config";

export async function GET() {
  const status = getUpdateStatus();
  const deploy = detectDeploymentInfo();

  return NextResponse.json({
    currentVersion: APP_CONFIG.version,
    deployMode: deploy.mode,
    deployLabel: deploy.label,
    canAutoUpdate: deploy.canAutoUpdate,
    manualCmd: deploy.manualCmd,
    status,
  });
}
