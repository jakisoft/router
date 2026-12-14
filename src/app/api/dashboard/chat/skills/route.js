import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import {
  listAgentSkills,
  getAgentSkill,
  installAgentSkill,
  deleteAgentSkill,
} from "@/lib/agentSkills";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get("slug");
    if (slug) {
      const skill = getAgentSkill(slug);
      return NextResponse.json({ skill });
    }
    const skills = listAgentSkills();
    return NextResponse.json({ skills });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to load skills" }, { status: 400 });
  }
}

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();
    const installed = await installAgentSkill({
      slug: body?.slug,
      name: body?.name,
      description: body?.description,
      content: body?.content,
      url: body?.url,
    });
    return NextResponse.json({ ok: true, skill: installed });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to install skill" }, { status: 400 });
  }
}

export async function DELETE(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get("slug") || "";
    if (!slug) return NextResponse.json({ error: "Missing slug" }, { status: 400 });
    const result = deleteAgentSkill(slug);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to delete skill" }, { status: 400 });
  }
}
