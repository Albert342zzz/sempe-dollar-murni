import AssistantChat from "@/components/Admin/assistant/AssistantChat";
import { assistantProvider } from "@/lib/assistant/agent";
import { ASSISTANT_SUGGESTIONS, PROVIDER_NAME } from "@/lib/assistant/suggestions";

export const dynamic = "force-dynamic";


export default function AssistantPage() {
  const provider = assistantProvider();
  return (
    <AssistantChat
      enabled={provider !== null}
      providerLabel={provider ? `${PROVIDER_NAME[provider.name]} (${provider.model})` : null}
      suggestions={ASSISTANT_SUGGESTIONS}
    />
  );
}
