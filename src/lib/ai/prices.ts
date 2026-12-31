// What an AI call costs. One table for the app's log and the evals.
//
// Dollars per million tokens, [input, output], for prompts up to 100K tokens
// (ours are a few thousand). Update it when a price or model changes: the log
// stores the cost at the moment of the call, so old rows stay right.

export const PRICE: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
};

// null: this model isn't in the table. Shown as "unknown", never as free.
export function costUsd(provider: string, model: string, inputTokens: number, outputTokens: number): number | null {
  if (provider === "gemini") return 0; // only ever used on the free tier
  const p = PRICE[model];
  return p ? (inputTokens * p[0] + outputTokens * p[1]) / 1e6 : null;
}
