import AssistantChat from "@/components/Admin/assistant/AssistantChat";
import { assistantProvider } from "@/lib/assistant/agent";

export const dynamic = "force-dynamic";

// Things the assistant can answer today (one sales tool). Grows with the tools.
const SUGGESTIONS = [
  "Berapa penjualan bulan ini?",
  "Bandingkan penjualan bulan ini dengan bulan lalu",
  "Rasa apa yang paling laku tahun ini?",
  "Berapa piutang yang belum dibayar bulan ini?",
];

const PROVIDER_NAME = { anthropic: "Claude", gemini: "Gemini" } as const;

export default function AssistantPage() {
  const provider = assistantProvider();
  return (
    <AssistantChat
      enabled={provider !== null}
      providerLabel={provider ? `${PROVIDER_NAME[provider.name]} (${provider.model})` : null}
      suggestions={SUGGESTIONS}
    />
  );
}
