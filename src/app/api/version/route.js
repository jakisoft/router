import { checkLatestVersion } from "@/lib/versionService";
import { getUpdateStatus } from "@/lib/appUpdater";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const force = searchParams.get("force") === "1" || searchParams.get("force") === "true";
  const info = await checkLatestVersion({ force });
  const activeUpdate = getUpdateStatus();

  return Response.json({
    ...info,
    activeUpdate: activeUpdate?.running ? activeUpdate : null,
    lastUpdate: activeUpdate || null,
  });
}
