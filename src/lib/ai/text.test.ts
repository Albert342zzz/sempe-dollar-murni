import { describe, expect, it } from "vitest";
import { DEFAULT_CLAUDE_MODEL, JOBS, fromFirstUser, textProvider } from "@/lib/ai/text";

describe("textProvider", () => {
  it("keeps Gemini until AI_PROVIDER asks for Claude", () => {
    expect(textProvider("insight", { GEMINI_API_KEY: "g" })).toBe("gemini");
    expect(textProvider("insight", { GEMINI_API_KEY: "g", ANTHROPIC_API_KEY: "a" })).toBe("gemini");
    expect(textProvider("insight", { AI_PROVIDER: "gemini", GEMINI_API_KEY: "g" })).toBe("gemini");
  });

  it("uses Claude when asked and a key is there", () => {
    expect(textProvider("insight", { AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "a" })).toBe("anthropic");
    expect(textProvider("insight", { AI_PROVIDER: "Claude", ANTHROPIC_API_KEY: "a" })).toBe("anthropic");
  });

  it("turns the AI off without a key", () => {
    expect(textProvider("insight", { AI_PROVIDER: "anthropic", GEMINI_API_KEY: "g" })).toBeNull(); // no silent switch to the free tier
    expect(textProvider("insight", {})).toBeNull();
  });

  it("turns the AI off for an unknown AI_PROVIDER, never falling back to Gemini", () => {
    expect(textProvider("chat", { AI_PROVIDER: "antropic", ANTHROPIC_API_KEY: "a", GEMINI_API_KEY: "g" })).toBeNull();
  });

  it("USE_AI_INSIGHT=false turns off the recommender and narratives but not the chat", () => {
    const env = { USE_AI_INSIGHT: "false", AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "a" };
    expect(textProvider("insight", env)).toBeNull();
    expect(textProvider("recommend", env)).toBeNull();
    expect(textProvider("chat", env)).toBe("anthropic");
  });
});

describe("fromFirstUser", () => {
  it("drops the greeting and anything before the first question", () => {
    expect(
      fromFirstUser([
        { role: "assistant", content: "Halo kak" },
        { role: "user", content: "Ada rasa keju?" },
        { role: "assistant", content: "Ada" },
        { role: "user", content: "Berapa?" },
      ]),
    ).toEqual([
      { role: "user", content: "Ada rasa keju?" },
      { role: "assistant", content: "Ada" },
      { role: "user", content: "Berapa?" },
    ]);
    expect(fromFirstUser([{ role: "assistant", content: "Halo" }])).toEqual([]);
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
