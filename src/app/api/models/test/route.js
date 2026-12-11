import { NextResponse } from "next/server";
import { pingModelByKind } from "./ping";

export async function POST(request) {
  const start = Date.now();
  try {
    const { model, kind } = await request.json();
    if (!model) return NextResponse.json({ error: "Model required" }, { status: 400 });
    const result = await pingModelByKind(model, kind || "llm");
    return NextResponse.json(result);
  } catch (err) {
    const message = err?.name === "TimeoutError"
      ? "Request timed out waiting for provider response"
      : (err?.message || "Test request failed");
    return NextResponse.json(
      {
        ok: false,
        status: err?.name === "TimeoutError" ? 504 : 500,
        latencyMs: Date.now() - start,
        error: message,
        rawResponse: message,
      },
      { status: 500 }
    );
  }
}
