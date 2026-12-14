import { NextResponse } from "next/server";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { listAdminAudits, clearAdminAudits } from "@/lib/adminAudit";

export async function GET(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category") || "all";
  const search = searchParams.get("search") || "";
  const limit = Number(searchParams.get("limit") || 120);
  return NextResponse.json({
    entries: listAdminAudits({ category, search, limit }),
  });
}

export async function DELETE(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  clearAdminAudits();
  return NextResponse.json({ ok: true });
}
