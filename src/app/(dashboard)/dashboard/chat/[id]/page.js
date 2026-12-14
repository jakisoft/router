import BasicChatPageClient from "../../basic-chat/BasicChatPageClient";

export default async function ChatSessionPage({ params }) {
  const { id } = await params;
  return <BasicChatPageClient initialSessionId={id || ""} />;
}
