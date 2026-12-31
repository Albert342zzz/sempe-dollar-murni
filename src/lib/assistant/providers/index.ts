// Which AI provider the assistant uses. Pure configuration, no code change:
//
//   ASSISTANT_PROVIDER = "gemini" | "anthropic"   (unset: assistant is off)
//   ASSISTANT_MODEL    = optional model id; each provider has a default
//
// Deliberately explicit: the real site also has GEMINI_API_KEY (for the public
// chat), and real shop data should not silently go to the Gemini free tier.

import { anthropicProvider } from "@/lib/assistant/providers/anthropic";
import { geminiProvider } from "@/lib/assistant/providers/gemini";
import type { AssistantProvider, ProviderName } from "@/lib/assistant/providers/types";

const DEFAULT_MODEL: Record<ProviderName, string> = {
  // Cheapest Claude; picking tools and explaining numbers is a small task.
  anthropic: "claude-haiku-5-5",
  // Free tier, used on the demo.
  gemini: "gemini-3.5-flash",
};

const ALIASES: Record<string, ProviderName> = { anthropic: "anthropic", claude: "anthropic", gemini: "gemini", google: "gemini" };

type Env = Record<string, string | undefined>;

export function getProvider(env: Env = process.env): AssistantProvider | null {
  const name = ALIASES[env.ASSISTANT_PROVIDER?.trim().toLowerCase() ?? ""];
  if (!name) return null;
  const model = env.ASSISTANT_MODEL?.trim() || DEFAULT_MODEL[name];
  return name === "anthropic" ? anthropicProvider(model) : geminiProvider(model);
}
