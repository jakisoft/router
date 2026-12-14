import { handleChat } from "@/sse/handlers/chat.js";
import { initTranslators } from "open-sse/translator/index.js";
import { assertDashboardAdmin } from "@/lib/dashboardAuthCheck";

let initialized = false;

async function ensureInitialized() {
  if (!initialized) {
    await initTranslators();
    initialized = true;
  }
}

export async function POST(request) {
  const auth = await assertDashboardAdmin(request);
  if (!auth.ok) return auth.response;
  await ensureInitialized();
  return await handleChat(request, null, { skipApiKeyCheck: true });
}
