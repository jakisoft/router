import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";
import { getChatRun, serializeRunSnapshot } from "@/lib/chatJobRunner";

export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;

  const { runId } = await context.params;
  const run = getChatRun(runId);
  if (!run) {
    return new Response(JSON.stringify({ error: "Run not found or already finished" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (eventName, payload) => {
        try {
          controller.enqueue(encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`));
        } catch {}
      };

      send("update", serializeRunSnapshot(run));

      if (run.status !== "running") {
        send("end", serializeRunSnapshot(run));
        try { controller.close(); } catch {}
        return;
      }

      const onDelta = (delta) => send("delta", delta);
      const onUpdate = (snap) => send("update", snap);
      const onEnd = (snap) => {
        send("end", snap);
        cleanup();
        try { controller.close(); } catch {}
      };

      const heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(`: keepalive\n\n`)); } catch {}
      }, 15000);

      run.emitter.on("delta", onDelta);
      run.emitter.on("update", onUpdate);
      run.emitter.once("end", onEnd);

      cleanup = () => {
        clearInterval(heartbeat);
        run.emitter.off("delta", onDelta);
        run.emitter.off("update", onUpdate);
        run.emitter.off("end", onEnd);
      };

      request.signal?.addEventListener?.("abort", () => {
        cleanup();
        try { controller.close(); } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
