import { NextResponse } from "next/server";
import { getApiKeyById, resetApiKeyUsage, getApiKeyUsage } from "@/lib/localDb";
import { getKeyRuntimeRateUsage } from "@/lib/keyLimitsEnforcer.js";

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const existing = await getApiKeyById(id);
    if (!existing) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }
    await resetApiKeyUsage(id);
    const usage = await getApiKeyUsage(id);
    return NextResponse.json({
      success: true,
      usage: {
        ...usage,
        ...getKeyRuntimeRateUsage(id),
      },
    });
  } catch (error) {
    console.log("Error resetting key usage:", error);
    return NextResponse.json({ error: "Failed to reset usage" }, { status: 500 });
  }
}
