import { describe, expect, it } from "vitest";
import { costUsd } from "./prices";
import { byFeature, commonQuestions, percentile, perDay, photoAccuracy, ratings, summarize, type CallRow } from "./stats";

const row = (r: Partial<CallRow>): CallRow => ({ createdAt: new Date("2026-12-27T03:00:00Z"), feature: "assistant", status: "ok", ms: 2000, costUsd: 0.001, rating: null, outcome: null, ...r });

describe("costUsd", () => {
  it("prices input and output tokens apart", () => {
    expect(costUsd("anthropic", "claude-haiku-5-5", 1_000_000, 1_000_000)).toBeCloseTo(0.6);
    expect(costUsd("anthropic", "claude-sonnet-5-5", 1000, 100)).toBeCloseTo(0.003);
  });
  it("says unknown, not free, for a model without a price", () => {
    expect(costUsd("anthropic", "claude-next", 1000, 100)).toBeNull();
    expect(costUsd("gemini", "gemini-3.5-flash", 1000, 100)).toBe(0);
  });
});

describe("percentile", () => {
  it("takes the value that p percent stay under", () => {
    const v = Array.from({ length: 100 }, (_, i) => 100 - i);
    expect([percentile(v, 50), percentile(v, 95), percentile(v, 100)]).toEqual([50, 95, 100]);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 50)).toBeNull();
  });
});

describe("summarize", () => {
  it("counts failures, but not a visitor who left", () => {
    const s = summarize([row({}), row({ status: "error", ms: 10, costUsd: 0 }), row({ status: "cut" }), row({ status: "stopped", costUsd: null })]);
    expect(s).toMatchObject({ calls: 4, failed: 2, unpriced: 1 });
    expect(s.cost).toBeCloseTo(0.002);
  });
  it("measures speed on finished answers only", () => {
    expect(summarize([row({ ms: 3000 }), row({ ms: 10, status: "error" })]).typicalMs).toBe(3000);
    expect(summarize([row({ status: "error" })]).typicalMs).toBeNull();
  });
  it("splits by feature and leaves unused ones out", () => {
    expect(byFeature([row({}), row({ feature: "chat" }), row({ feature: "chat" })]).map((f) => [f.feature, f.calls])).toEqual([["assistant", 1], ["chat", 2]]);
  });
});

describe("perDay", () => {
  it("uses the day in Indonesia and keeps empty days", () => {
    const now = new Date("2026-12-27T10:00:00Z");
    const days = perDay([row({ createdAt: new Date("2026-12-25T18:00:00Z") }), row({ status: "error" })], 3, now); // 18:00 UTC is 01:00 the next day
    expect(days).toEqual([{ day: "2026-12-25", calls: 0, failed: 0 }, { day: "2026-12-26", calls: 1, failed: 0 }, { day: "2026-12-27", calls: 1, failed: 1 }]);
  });
});

describe("feedback", () => {
  it("counts ratings of the assistant only", () => {
    expect(ratings([row({ rating: 1 }), row({ rating: -1 }), row({}), row({ status: "error" }), row({ feature: "chat", rating: 1 })])).toEqual({ good: 1, bad: 1, answers: 3 });
  });
  it("measures photos on the notas that were saved", () => {
    const photo = (outcome: unknown) => row({ feature: "nota-photo", outcome });
    expect(
      photoAccuracy([
        photo({ lines: 3, linesKept: 3, changed: [], unmarked: [] }),
        photo({ lines: 2, linesKept: 1, changed: ["items"], unmarked: ["items"] }),
        photo(null),
        photo({ lines: "x" }),
      ]),
    ).toEqual({ photos: 4, saved: 2, untouched: 1, lines: 5, linesKept: 4, unmarked: 1 });
  });
  it("groups the same question typed differently", () => {
    expect(commonQuestions(["Bulan ini berapa?", "bulan ini  berapa", "Stok?", "BULAN INI BERAPA!"])).toEqual([{ question: "Bulan ini berapa?", times: 3 }]);
  });
});
