import { describe, expect, it } from "vitest";
import { FinishReason, type GenerateContentResponse } from "@google/genai";
import { getProvider } from "@/lib/assistant/providers";
import { readGeminiReply } from "@/lib/assistant/providers/gemini";

const res = (r: object) => r as GenerateContentResponse;

describe("getProvider", () => {
  it("is off unless ASSISTANT_PROVIDER is set", () => {
    expect(getProvider({ GEMINI_API_KEY: "x" })).toBeNull();
  });

  it("picks the provider and its default model, or ASSISTANT_MODEL", () => {
    expect(getProvider({ ASSISTANT_PROVIDER: "Gemini" })).toMatchObject({ name: "gemini", model: "gemini-3.5-flash" });
    expect(getProvider({ ASSISTANT_PROVIDER: "claude" })).toMatchObject({ name: "anthropic", model: "claude-haiku-5-5" });
    expect(
      getProvider({ ASSISTANT_PROVIDER: "anthropic", ASSISTANT_MODEL: "claude-sonnet-5-5" })?.model,
    ).toBe("claude-sonnet-5-5");
  });
});

describe("readGeminiReply", () => {
  it("reads function calls, makes up missing ids and adds thinking tokens to output", () => {
    const r = readGeminiReply(
      res({
        candidates: [
          {
            finishReason: FinishReason.STOP,
            content: {
              role: "model",
              parts: [
                { text: "mikir...", thought: true },
                { functionCall: { name: "get_sales_summary", args: { year: 2026, month: 11 } }, thoughtSignature: "sig" },
                { functionCall: { id: "c2", name: "get_sales_summary", args: { year: 2026, month: 12 } } },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 40, thoughtsTokenCount: 60 },
      }),
      "gemini-x",
      0,
    );
    expect(r.stop).toBe("tool_use");
    expect(r.text).toBe("");
    expect(r.toolCalls.map((c) => c.id)).toEqual(["0-1", "c2"]);
    expect([...r.syntheticIds]).toEqual(["0-1"]);
    expect(r.usage).toEqual({ inputTokens: 500, outputTokens: 100, cacheReadTokens: 0 });
    expect(r.content?.parts?.[1].thoughtSignature).toBe("sig"); // kept for the history
  });

  it("returns the answer text without thoughts", () => {
    const r = readGeminiReply(
      res({ candidates: [{ finishReason: FinishReason.STOP, content: { role: "model", parts: [{ text: "x", thought: true }, { text: "Total Rp 1.000" }] } }] }),
      "gemini-x",
      1,
    );
    expect(r).toMatchObject({ stop: "end_turn", text: "Total Rp 1.000" });
  });

  it("treats safety blocks as a refusal", () => {
    expect(readGeminiReply(res({ candidates: [{ finishReason: FinishReason.SAFETY }] }), "g", 0).stop).toBe("refusal");
    expect(readGeminiReply(res({ promptFeedback: { blockReason: "OTHER" } }), "g", 0).stop).toBe("refusal");
  });
});
