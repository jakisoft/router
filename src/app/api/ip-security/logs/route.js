import { NextResponse } from "next/server";
import { clearIpRequestLogs } from "@/lib/localDb";
import { normalizeIp } from "@/lib/ipSecurity";

export const dynamic = "force-dynamic";

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawIp = searchParams.get("ip");
    const ip = rawIp ? normalizeIp(rawIp) : null;
    const deleted = await clearIpRequestLogs(ip);
    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    console.log("Error clearing IP logs:", error);
    return NextResponse.json({ error: "Failed to clear IP logs" }, { status: 500 });
  }
}
