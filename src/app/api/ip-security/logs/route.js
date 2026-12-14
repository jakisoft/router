import { NextResponse } from "next/server";
import { clearIpRequestLogs, clearLoginAttempts, clearSecurityThreats } from "@/lib/localDb";
import { normalizeIp } from "@/lib/ipSecurity";

export const dynamic = "force-dynamic";

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawIp = searchParams.get("ip");
    const type = searchParams.get("type") || "requests";
    const ip = rawIp ? normalizeIp(rawIp) : null;

    let deleted = 0;
    if (type === "logins") {
      deleted = await clearLoginAttempts(ip);
    } else if (type === "threats") {
      deleted = await clearSecurityThreats(ip);
    } else if (type === "web") {
      deleted = await clearIpRequestLogs(ip, "web");
    } else if (type === "api") {
      deleted = await clearIpRequestLogs(ip, "api");
    } else if (type === "all") {
      const [a, b, c] = await Promise.all([
        clearIpRequestLogs(ip),
        clearLoginAttempts(ip),
        clearSecurityThreats(ip),
      ]);
      deleted = a + b + c;
    } else {
      deleted = await clearIpRequestLogs(ip, "api");
    }
    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    console.log("Error clearing IP security logs:", error);
    return NextResponse.json({ error: "Failed to clear logs" }, { status: 500 });
  }
}
