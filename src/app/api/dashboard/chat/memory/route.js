import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { listMemories, searchMemories, saveMemory, deleteMemory } from "@/lib/agentMemory";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q");
    const memories = q ? searchMemories(q) : listMemories();
    return NextResponse.json({ memories });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to load memories" }, { status: 400 });
  }
}

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();
    const memory = saveMemory({
      key: body?.key,
      content: body?.content,
      tags: body?.tags,
    });
    return NextResponse.json({ ok: true, memory });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to save memory" }, { status: 400 });
  }
}

export async function DELETE(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id") || searchParams.get("key") || "";
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
    const result = deleteMemory(id);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to delete memory" }, { status: 400 });
  }
}
