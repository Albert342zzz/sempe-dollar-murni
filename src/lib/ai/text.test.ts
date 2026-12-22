import { describe, expect, it } from "vitest";
import { DEFAULT_CLAUDE_MODEL, JOBS, textProvider } from "@/lib/ai/text";

describe("textProvider", () => {
  it("keeps Gemini until AI_PROVIDER asks for Claude", () => {
    expect(textProvider({ GEMINI_API_KEY: "g" })).toBe("gemini");
    expect(textProvider({ GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" })).toBe("gemini");
  });

  it("uses Claude when asked and a key is there", () => {
    expect(textProvider({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "a" })).toBe("anthropic");
    expect(textProvider({ AI_PROVIDER: "Claude", ANTHROPIC_API_KEY: "a" })).toBe("anthropic");
  });

  it("turns the AI off without a key or with USE_AI_INSIGHT=false", () => {
    expect(textProvider({ AI_PROVIDER: "anthropic", GEMINI_API_KEY: "g" })).toBeNull(); // no silent switch to the free tier
    expect(textProvider({})).toBeNull();
    expect(textProvider({ USE_AI_INSIGHT: "false", AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "a" })).toBeNull();
  });
});

describe("job settings", () => {
  it("run on the cheap model with low effort and a daily ceiling", () => {
    expect(DEFAULT_CLAUDE_MODEL).toBe("claude-haiku-5-5");
    for (const job of Object.values(JOBS)) {
      expect(["low", "medium"]).toContain(job.effort);
      expect(job.perDay).toBeGreaterThan(0);
      expect(job.maxTokens).toBeGreaterThanOrEqual(1024); // room for thinking plus the answer
    }
  });
});
