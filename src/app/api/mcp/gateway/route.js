import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getProviderConnections, getCombos, validateApiKey } from "@/lib/localDb";
import { verifyDashboardAuthToken } from "@/lib/auth/dashboardSession.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TOOLS = [
  { name: "list_providers", description: "List connected providers (redacted: no credentials).", inputSchema: { type: "object", properties: { activeOnly: { type: "boolean" } } } },
  { name: "list_combos", description: "List combos with their member models.", inputSchema: { type: "object", properties: {} } },
  { name: "health_summary", description: "Per-provider connection counts and error counts.", inputSchema: { type: "object", properties: {} } },
];

async function authorized(request) {
  const auth = request.headers.get("authorization") || "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (bearer) {
    try { if (await validateApiKey(bearer)) return true; } catch {}
  }
  try {
    const store = await cookies();
    if (await verifyDashboardAuthToken(store.get("auth_token")?.value || null)) return true;
  } catch {}
  return false;
}

async function runTool(name, args) {
  switch (name) {
    case "list_providers": {
      const conns = await getProviderConnections();
      const list = conns
        .filter((c) => !args?.activeOnly || c.isActive !== false)
        .map((c) => ({ id: c.id, provider: c.provider, authType: c.authType, name: c.name, isActive: c.isActive !== false, testStatus: c.providerSpecificData?.testStatus || null }));
      return { providers: list, count: list.length };
    }
    case "list_combos": {
      const combos = await getCombos();
      return { combos: combos.map((c) => ({ id: c.id, name: c.name, kind: c.kind || null, models: c.models || [] })), count: combos.length };
    }
    case "health_summary": {
      const conns = await getProviderConnections();
      const summary = {};
      for (const c of conns) {
        const key = c.provider;
        if (!summary[key]) summary[key] = { provider: key, total: 0, connected: 0, error: 0 };
        summary[key].total++;
        if (c.isActive !== false) summary[key].connected++;
        if (c.providerSpecificData?.testStatus === "error") summary[key].error++;
      }
      return { providers: Object.values(summary) };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export async function GET() {
  return NextResponse.json({
    name: "9router-gateway",
    version: "0.5.112",
    protocol: "mcp-json-rpc-over-http",
    tools: TOOLS.map((t) => t.name),
    mutatingTools: [],
  });
}

export async function POST(request) {
  if (!(await authorized(request))) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const id = body?.id ?? null;
  const err = (code, message) => NextResponse.json({ jsonrpc: "2.0", id, error: { code, message } });
  const ok = (result) => NextResponse.json({ jsonrpc: "2.0", id, result });
  try {
    if (!body || body.jsonrpc !== "2.0" || typeof body.method !== "string") return err(-32600, "Invalid JSON-RPC request");
    switch (body.method) {
      case "tools/list":
        return ok({ tools: TOOLS });
      case "tools/call": {
        const { name, arguments: toolArgs } = body.params || {};
        if (!name) return err(-32602, "Missing tool name");
        try {
          const res = await runTool(name, toolArgs);
          return ok({ content: [{ type: "text", text: JSON.stringify(res, null, 2) }] });
        } catch (e) {
          return err(-32603, e?.message || "Tool execution failed");
        }
      }
      default:
        return err(-32601, `Method not found: ${body.method}`);
    }
  } catch (e) {
    return err(-32603, e?.message || "Internal error");
  }
}
