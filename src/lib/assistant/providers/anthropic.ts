// Claude adapter (Anthropic Messages API, official SDK).

import Anthropic from "@anthropic-ai/sdk";
import { answerText, splitResponse } from "@/lib/assistant/loop-helpers";
import {
  ProviderError,
  type AssistantProvider,
  type ModelTurn,
  type ProviderSession,
  type ToolResult,
  type ToolSpec,
} from "@/lib/assistant/providers/types";

type Msg = Anthropic.Beta.Messages.BetaMessageParam;

const MAX_TOKENS = 16_000;

let client: Anthropic | null = null;
// Reads ANTHROPIC_API_KEY from the environment. Never put the key in code.
const anthropic = () => (client ??= new Anthropic());

function toClaudeTool(t: ToolSpec): Anthropic.Beta.Messages.BetaTool {
  return {
    name: t.name,
    description: t.description,
    input_schema: { ...t.parameters, type: "object" },
    // The request is streamed: let tool arguments stream as they are generated.
    // The API then skips its own validation; runTool() always validates.
    eager_input_streaming: true,
  };
}

function toProviderError(err: unknown): unknown {
  if (err instanceof Anthropic.RateLimitError) return new ProviderError("rate_limit", err.message, 429);
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new ProviderError("auth", err.message, err.status);
  }
  if (err instanceof Anthropic.APIError) return new ProviderError("unavailable", err.message, err.status);
  return err;
}

// How hard the model thinks, and how many tokens it spends doing so.
export type Effort = "low" | "medium" | "high";

export function anthropicProvider(model: string, effort: Effort = "medium"): AssistantProvider {
  // Server-side fallback: if Claude's safety filter declines, the API retries on
  // the model Anthropic recommends, inside the same request. Haiku has no
  // fallback model, so the parameter is only sent for the larger models.
  const fallback = model.startsWith("claude-haiku")
    ? {}
    : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

  return {
    name: "anthropic",
    model,
    isConfigured: () => Boolean(process.env.ANTHROPIC_API_KEY),

    start({ system, tools, history, question }): ProviderSession {
      const messages: Msg[] = [
        ...history.map((t): Msg => ({ role: t.role, content: t.text })),
        { role: "user", content: question },
      ];
      const claudeTools = tools.map(toClaudeTool);

      return {
        async next(): Promise<ModelTurn> {
          let msg: Anthropic.Beta.Messages.BetaMessage | undefined;
          // A dropped connection or unparseable streamed tool arguments surface
          // as non-API errors: retry those up to twice. API errors are final.
          for (let attempt = 0; !msg; attempt++) {
            try {
              msg = await anthropic()
                .beta.messages.stream({
                  model,
                  max_tokens: MAX_TOKENS,
                  system: system.map((text) => ({ type: "text" as const, text })),
                  tools: claudeTools,
                  messages,
                  output_config: { effort },
                  ...fallback,
                })
                .finalMessage();
            } catch (err) {
              if (err instanceof Anthropic.APIError || attempt >= 2) throw toProviderError(err);
            }
          }

          const { echo, toolUses } = splitResponse(msg.content);
          messages.push({ role: "assistant", content: echo });

          const stop =
            msg.stop_reason === "refusal"
              ? "refusal"
              : msg.stop_reason === "max_tokens"
                ? "max_tokens"
                : toolUses.length > 0
                  ? "tool_use"
                  : "end_turn";

          return {
            stop,
            text: answerText(msg.content),
            toolCalls: toolUses.map((t) => ({ id: t.id, name: t.name, input: t.input })),
            usage: {
              inputTokens: msg.usage.input_tokens,
              outputTokens: msg.usage.output_tokens,
              cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0,
            },
            model: msg.model,
          };
        },

        addToolResults(results: ToolResult[]) {
          // All results of one turn go back in ONE user message.
          messages.push({
            role: "user",
            content: results.map((r) =>
              r.ok
                ? { type: "tool_result" as const, tool_use_id: r.call.id, content: JSON.stringify(r.output) }
                : { type: "tool_result" as const, tool_use_id: r.call.id, content: r.error, is_error: true },
            ),
          });
        },
      };
    },
  };
}
