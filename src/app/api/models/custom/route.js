import { NextResponse } from "next/server";
import { getCustomModels, addCustomModel, updateCustomModel, deleteCustomModel } from "@/models";
import { CAPACITY_META, isSttTransport, sanitizeMediaKinds } from "@/shared/constants/models";

export const dynamic = "force-dynamic";

function sanitizeCaps(caps) {
  if (!caps || typeof caps !== "object") return null;
  const clean = {};
  for (const key of Object.keys(CAPACITY_META)) {
    if (typeof caps[key] === "boolean") clean[key] = caps[key];
  }
  return Object.keys(clean).length ? clean : null;
}

function sanitizeTransport(transport, type, mediaKinds) {
  const supportsStt = type === "stt" || (Array.isArray(mediaKinds) && mediaKinds.includes("stt"));
  if (!supportsStt || !isSttTransport(transport)) return null;
  return transport.trim();
}

export async function GET() {
  try {
    const models = await getCustomModels();
    return NextResponse.json({ models });
  } catch (error) {
    console.log("Error fetching custom models:", error);
    return NextResponse.json({ error: "Failed to fetch custom models" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { providerAlias, id, type, name, caps, transport, mediaKinds, chatEnabled } = await request.json();
    if (!providerAlias || !id) {
      return NextResponse.json({ error: "providerAlias and id required" }, { status: 400 });
    }
    const cleanCaps = sanitizeCaps(caps);
    const cleanMediaKinds = sanitizeMediaKinds(mediaKinds);
    const cleanTransport = sanitizeTransport(transport, type || "llm", cleanMediaKinds);
    const added = await addCustomModel({
      providerAlias,
      id,
      type: type || "llm",
      name,
      ...(cleanCaps ? { caps: cleanCaps } : {}),
      ...(cleanTransport ? { transport: cleanTransport } : {}),
      ...(cleanMediaKinds.length > 0 ? { mediaKinds: cleanMediaKinds } : {}),
      ...(typeof chatEnabled === "boolean" ? { chatEnabled } : {}),
    });
    return NextResponse.json({ success: true, added });
  } catch (error) {
    console.log("Error adding custom model:", error);
    return NextResponse.json({ error: "Failed to add custom model" }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const { providerAlias, originalId, id, type, name, caps, transport, mediaKinds, chatEnabled } = await request.json();
    const targetId = String(id || originalId || "").trim();
    if (!providerAlias || !targetId) {
      return NextResponse.json({ error: "providerAlias and id required" }, { status: 400 });
    }
    const cleanCaps = caps === undefined ? undefined : sanitizeCaps(caps);
    const cleanMediaKinds = mediaKinds === undefined ? undefined : sanitizeMediaKinds(mediaKinds);
    const cleanTransport = transport === undefined ? undefined : sanitizeTransport(transport, type || "llm", cleanMediaKinds);
    const cleanChatEnabled = typeof chatEnabled === "boolean" ? chatEnabled : undefined;
    const updated = await updateCustomModel({
      providerAlias,
      originalId: originalId || targetId,
      id: targetId,
      type: type || "llm",
      name,
      caps: cleanCaps,
      transport: cleanTransport,
      mediaKinds: cleanMediaKinds,
      chatEnabled: cleanChatEnabled,
    });
    return NextResponse.json({ success: true, model: updated });
  } catch (error) {
    console.log("Error updating custom model:", error);
    return NextResponse.json({ error: "Failed to update custom model" }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const providerAlias = searchParams.get("providerAlias");
    const id = searchParams.get("id");
    const type = searchParams.get("type") || "llm";
    if (!providerAlias || !id) {
      return NextResponse.json({ error: "providerAlias and id required" }, { status: 400 });
    }
    await deleteCustomModel({ providerAlias, id, type });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.log("Error deleting custom model:", error);
    return NextResponse.json({ error: "Failed to delete custom model" }, { status: 500 });
  }
}
