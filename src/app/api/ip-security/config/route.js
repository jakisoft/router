import { NextResponse } from "next/server";
import { getSecurityConfig, updateSecurityConfig } from "@/lib/localDb";
import { invalidateSecurityConfigCache } from "@/lib/securityEngine";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const config = await getSecurityConfig();
    return NextResponse.json({ config });
  } catch (error) {
    console.log("Error loading security config:", error);
    return NextResponse.json({ error: "Failed to load security config" }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const config = await updateSecurityConfig(body || {});
    invalidateSecurityConfigCache();
    return NextResponse.json({ config });
  } catch (error) {
    console.log("Error updating security config:", error);
    return NextResponse.json({ error: "Failed to update security config" }, { status: 500 });
  }
}
