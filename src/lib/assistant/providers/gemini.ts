// Gemini adapter (Google Gen AI SDK, function calling).
//
// Meant for the DEMO: the free tier is free, but Google may use free-tier
// prompts and answers to improve its products. Demo data is fake, so that is
// fine there; for real shop data use Claude (or a paid Gemini plan).

import {
  ApiError,
  FinishReason,
  GoogleGenAI,
  type Content,
  type GenerateContentResponse,
} from "@google/genai";
import {
  ProviderError,
  type AssistantProvider,
  type ModelTurn,
  type ProviderSession,
  type ToolCall,
  type ToolResult,
} from "@/lib/assistant/providers/types";

const apiKey = () => process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;

// The SDK has no request timeout by default, and a busy free-tier model can
// hang for minutes. 60s per call, then a clean "unavailable" error.
const TIMEOUT_MS = 60_000;

let client: GoogleGenAI | null = null;
const gemini = () => (client ??= new GoogleGenAI({ apiKey: apiKey(), httpOptions: { timeout: TIMEOUT_MS } }));

// Finish reasons that mean "a safety/policy filter stopped the answer".
const BLOCKED = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.BLOCKLIST,
  FinishReason.SPII,
  FinishReason.RECITATION,
]);

export type GeminiReply = ModelTurn & {
  // The model's message to append to the history, unchanged (it carries the
  // thought signatures Gemini needs back with the function results).
  content: Content | null;
  // Gemini sometimes emits a malformed function call; worth one more try.
  malformed: boolean;
  // ids Gemini didn't send (we made them up); left out of functionResponse.
  syntheticIds: Set<string>;
};

// Pure: map one Gemini response to the provider-neutral turn. Tested on its own.
export function readGeminiReply(res: GenerateContentResponse, model: string, step: number): GeminiReply {
  const u = res.usageMetadata;
  const usage = {
    inputTokens: (u?.promptTokenCount ?? 0) + (u?.toolUsePromptTokenCount ?? 0),
    outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
    cacheReadTokens: u?.cachedContentTokenCount ?? 0,
  };
  const cand = res.candidates?.[0];
  const base = { usage, model: res.modelVersion ?? model, syntheticIds: new Set<string>() };

  if (!cand || res.promptFeedback?.blockReason || BLOCKED.has(cand.finishReason ?? "")) {
    return { ...base, stop: "refusal", text: "", toolCalls: [], content: null, malformed: false };
  }

  const parts = cand.content?.parts ?? [];
  const toolCalls: ToolCall[] = [];
  parts.forEach((p, i) => {
    if (!p.functionCall) return;
    const id = p.functionCall.id ?? `${step}-${i}`;
    if (!p.functionCall.id) base.syntheticIds.add(id);
    toolCalls.push({ id, name: p.functionCall.name ?? "", input: p.functionCall.args ?? {} });
  });
  const text = parts
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();

  const stop =
    cand.finishReason === FinishReason.MAX_TOKENS ? "max_tokens" : toolCalls.length > 0 ? "tool_use" : "end_turn";

  return {
    ...base,
    stop,
    text,
    toolCalls,
    content: cand.content ?? null,
    malformed: cand.finishReason === FinishReason.MALFORMED_FUNCTION_CALL,
  };
}

function toProviderError(err: unknown): unknown {
  if (!(err instanceof ApiError)) return err;
  if (err.status === 429) return new ProviderError("rate_limit", err.message, 429);
  if (err.status === 401 || err.status === 403) return new ProviderError("auth", err.message, err.status);
  return new ProviderError("unavailable", err.message, err.status);
}

export function geminiProvider(model: string): AssistantProvider {
  return {
    name: "gemini",
    model,
    isConfigured: () => Boolean(apiKey()),

    start({ system, tools, history, question }): ProviderSession {
      // Gemini calls the assistant role "model".
      const contents: Content[] = [
        ...history.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.text }] })),
        { role: "user", parts: [{ text: question }] },
      ];
      const config = {
        systemInstruction: system.join("\n\n"),
        tools: [
          {
            functionDeclarations: tools.map((t) => ({
              name: t.name,
              description: t.description,
              parametersJsonSchema: t.parameters,
            })),
          },
        ],
      };
      let step = 0;
      let syntheticIds = new Set<string>();

      return {
        async next(): Promise<ModelTurn> {
          for (let attempt = 0; ; attempt++) {
            let res: GenerateContentResponse;
            try {
              res = await gemini().models.generateContent({ model, contents, config });
            } catch (err) {
              throw toProviderError(err);
            }
            const reply = readGeminiReply(res, model, step++);
            if (reply.malformed && attempt < 1) continue;
            if (reply.content) contents.push(reply.content);
            syntheticIds = reply.syntheticIds;
            return reply;
          }
        },

        addToolResults(results: ToolResult[]) {
          // Gemini expects { output } on success and { error } on failure, all
          // results of one turn in one "user" message.
          contents.push({
            role: "user",
            parts: results.map((r) => ({
              functionResponse: {
                ...(syntheticIds.has(r.call.id) ? {} : { id: r.call.id }),
                name: r.call.name,
                response: r.ok ? { output: r.output } : { error: r.error },
              },
            })),
          });
        },
      };
    },
  };
}
