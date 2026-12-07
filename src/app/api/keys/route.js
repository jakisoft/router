import { NextResponse } from "next/server";
import { getApiKeys, createApiKey, getAllApiKeyUsage } from "@/lib/localDb";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { validateKeyAccessInput } from "@/shared/utils/keyAccess.js";
import { validateKeyLimitsInput } from "@/shared/utils/keyLimits.js";
import { getKeyRuntimeRateUsage } from "@/lib/keyLimitsEnforcer.js";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [keys, usageMap] = await Promise.all([
      getApiKeys(),
      getAllApiKeyUsage().catch(() => ({})),
    ]);
    const enriched = keys.map((k) => ({
      ...k,
      usage: {
        ...(usageMap[k.id] || {
          totalRequests: 0,
          totalTokens: 0,
          totalCost: 0,
          dayRequests: 0,
          dayTokens: 0,
          dayCost: 0,
          monthRequests: 0,
          monthTokens: 0,
          monthCost: 0,
          lastUsedAt: null,
        }),
        ...getKeyRuntimeRateUsage(k.id),
      },
    }));
    return NextResponse.json({ keys: enriched });
  } catch (error) {
    console.log("Error fetching keys:", error);
    return NextResponse.json({ error: "Failed to fetch keys" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { name, access, limits } = body;

    if (!name || !String(name).trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    let validatedAccess = null;
    if (access !== undefined && access !== null) {
      const checked = validateKeyAccessInput(access);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: 400 });
      }
      validatedAccess = checked.value;
    }

    let validatedLimits = null;
    if (limits !== undefined && limits !== null) {
      const checkedLimits = validateKeyLimitsInput(limits);
      if (!checkedLimits.ok) {
        return NextResponse.json({ error: checkedLimits.error }, { status: 400 });
      }
      validatedLimits = checkedLimits.value;
    }

    const machineId = await getConsistentMachineId();
    const apiKey = await createApiKey(String(name).trim(), machineId, validatedAccess, validatedLimits);

    return NextResponse.json({
      key: apiKey.key,
      name: apiKey.name,
      id: apiKey.id,
      machineId: apiKey.machineId,
      access: apiKey.access,
      limits: apiKey.limits,
    }, { status: 201 });
  } catch (error) {
    console.log("Error creating key:", error);
    return NextResponse.json({ error: "Failed to create key" }, { status: 500 });
  }
}
