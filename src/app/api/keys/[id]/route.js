import { NextResponse } from "next/server";
import { deleteApiKey, getApiKeyById, updateApiKey, getApiKeyUsage } from "@/lib/localDb";
import { validateKeyAccessInput } from "@/shared/utils/keyAccess.js";
import { validateKeyLimitsInput } from "@/shared/utils/keyLimits.js";
import { getKeyRuntimeRateUsage } from "@/lib/keyLimitsEnforcer.js";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const key = await getApiKeyById(id);
    if (!key) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }
    const usage = await getApiKeyUsage(id).catch(() => null);
    return NextResponse.json({
      key: {
        ...key,
        usage: {
          ...(usage || {}),
          ...getKeyRuntimeRateUsage(id),
        },
      },
    });
  } catch (error) {
    console.log("Error fetching key:", error);
    return NextResponse.json({ error: "Failed to fetch key" }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { isActive, access, limits, name, note } = body;

    const existing = await getApiKeyById(id);
    if (!existing) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }

    const updateData = {};
    if (isActive !== undefined) updateData.isActive = isActive;
    if (typeof name === "string" && name.trim()) updateData.name = name.trim();
    if (access !== undefined) {
      const checked = validateKeyAccessInput(access);
      if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
      updateData.access = checked.value;
    }
    if (limits !== undefined || typeof note === "string") {
      const baseLimits = limits !== undefined ? limits : (existing.limits || {});
      const mergedInput = typeof note === "string" ? { ...baseLimits, note } : { note: existing.limits?.note || "", ...baseLimits };
      const checkedLimits = validateKeyLimitsInput(mergedInput);
      if (!checkedLimits.ok) return NextResponse.json({ error: checkedLimits.error }, { status: 400 });
      updateData.limits = checkedLimits.value;
    }

    const updated = await updateApiKey(id, updateData);
    const usage = await getApiKeyUsage(id).catch(() => null);

    return NextResponse.json({
      key: {
        ...updated,
        usage: {
          ...(usage || {}),
          ...getKeyRuntimeRateUsage(id),
        },
      },
    });
  } catch (error) {
    console.log("Error updating key:", error);
    return NextResponse.json({ error: "Failed to update key" }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;

    const deleted = await deleteApiKey(id);
    if (!deleted) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Key deleted successfully" });
  } catch (error) {
    console.log("Error deleting key:", error);
    return NextResponse.json({ error: "Failed to delete key" }, { status: 500 });
  }
}
