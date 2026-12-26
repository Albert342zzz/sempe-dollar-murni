// Runs the assistant's eval set and reports accuracy, cost and speed.
//
//   pnpm eval                                      Claude Haiku, every question once
//   pnpm eval --models haiku,sonnet --trials 3     compare models, three times each
//   pnpm eval --only trap                          one category, or one case id
//
// Model names: haiku, sonnet, gemini, or haiku:low / haiku:high for the effort.
// It costs money: --max-cost (default 1 dollar) stops the run when reached.
// Every answer is written to evals/assistant/runs/ (git-ignored) to read back.
import "../../scripts/load-env.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { runAssistant } from "../../src/lib/assistant/agent";
import { runTool } from "../../src/lib/assistant/tools";
import { anthropicProvider, type Effort } from "../../src/lib/assistant/providers/anthropic";
import { geminiProvider } from "../../src/lib/assistant/providers/gemini";
import { cases, type Case } from "./cases";
import { frozenSalesSummary, TODAY } from "./dataset";
import { gradeByCode, wordsIn, type Check } from "./grade";
import { judge, JUDGE_MODEL } from "./judge";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const names = (arg("models") ?? "haiku").split(",");
const trials = Number(arg("trials") ?? 1);
const only = arg("only");
const maxCost = Number(arg("max-cost") ?? 1);
const chosen = cases.filter((c) => !only || c.category === only || c.id === only);

// Dollars per million tokens, input and output (Claude pricing page, November 2026).
const PRICE: Record<string, [number, number]> = { "claude-haiku-5-5": [0.1, 0.5], "claude-sonnet-5-5": [2, 10] };
const costOf = (model: string, input: number, output: number) => (PRICE[model] ? (input * PRICE[model][0] + output * PRICE[model][1]) / 1e6 : 0);

const MODELS: Record<string, { id: string; parallel: number }> = {
  haiku: { id: "claude-haiku-5-5", parallel: 8 },
  sonnet: { id: "claude-sonnet-5-5", parallel: 10 },
  gemini: { id: "gemini-3.5-flash", parallel: 1 }, // the free tier allows few requests a minute
};
function providerFor(name: string) {
  const [short, effort] = name.split(":");
  const m = MODELS[short];
  if (!m) throw new Error(`Unknown model ${name}: use ${Object.keys(MODELS).join(", ")}`);
  return { ...m, provider: short === "gemini" ? geminiProvider(m.id) : anthropicProvider(m.id, effort as Effort | undefined) };
}

type Result = { name: string; case: Case; trial: number; pass: boolean; error?: string; answer: string; steps: unknown[]; checks: Check[]; seconds: number; input: number; output: number; cost: number };
let spent = 0;
let judgeCost = 0;

const wait = (seconds: number) => new Promise((r) => setTimeout(r, seconds * 1000));

// Over the requests or tokens per minute: wait and ask again, so that a busy
// minute doesn't leave holes in the results.
async function runCase(name: string, c: Case, trial: number): Promise<Result> {
  for (let attempt = 1; ; attempt++) {
    const r = await tryCase(name, c, trial);
    if (attempt === 4 || !r.error || !/429|529|503/.test(r.error)) return r;
    await wait(15 * attempt);
  }
}

async function tryCase(name: string, c: Case, trial: number): Promise<Result> {
  const { provider, id } = providerFor(name);
  const toolResults: unknown[] = [];
  const base = { name, case: c, trial };
  const started = Date.now();
  try {
    const r = await runAssistant(c.question, {
      provider,
      history: c.history,
      today: TODAY,
      runTool: async (tool, input) => {
        const o = await runTool(tool, input, { getSalesSummary: frozenSalesSummary });
        if (o.ok) toolResults.push(o.result);
        return o;
      },
    });
    const seconds = (Date.now() - started) / 1000;
    const cost = costOf(id, r.usage.inputTokens, r.usage.outputTokens);
    spent += cost;
    const chat = [...(c.history ?? []).map((t) => t.text), c.question].join("\n");
    const checks = gradeByCode(c, { answer: r.answer, steps: r.steps, toolResults, stopReason: r.stopReason, chat });
    if (c.judge) {
      const v = await judge(c.judge, c.question, r.answer);
      const jc = costOf(JUDGE_MODEL, v.inputTokens, v.outputTokens);
      judgeCost += jc;
      spent += jc;
      checks.push({ name: "judge", pass: v.pass, note: v.reason });
    }
    return { ...base, pass: checks.every((k) => k.pass), answer: r.answer, steps: r.steps, checks, seconds, input: r.usage.inputTokens, output: r.usage.outputTokens, cost };
  } catch (e) {
    // Kept apart from wrong answers: a network or quota problem says nothing about the model.
    return { ...base, pass: false, error: String((e as Error).message).slice(0, 200), answer: "", steps: [], checks: [], seconds: 0, input: 0, output: 0, cost: 0 };
  }
}

const at = (list: number[], q: number) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] ?? 0;
const results: Result[] = [];
let skipped = 0;

await Promise.all(
  names.map(async (name) => {
    const queue = Array.from({ length: trials }, (_, t) => chosen.map((c) => ({ c, trial: t + 1 }))).flat();
    await Promise.all(
      Array.from({ length: providerFor(name).parallel }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          if (spent >= maxCost) skipped++;
          else results.push(await runCase(name, next.c, next.trial));
        }
      }),
    );
  }),
);

// ---- report -----------------------------------------------------------------
const categories = [...new Set(chosen.map((c) => c.category))];
console.log(`\n${chosen.length} questions x ${trials} · today is ${TODAY} in the data\n`);
for (const name of names) {
  const all = results.filter((r) => r.name === name);
  const ran = all.filter((r) => !r.error);
  const right = ran.filter((r) => r.pass).length;
  const perQuestion = ran.reduce((s, r) => s + r.cost, 0) / (ran.length || 1);
  console.log(`${name}: ${right}/${ran.length} right (${((right / (ran.length || 1)) * 100).toFixed(0)}%) · $${perQuestion.toFixed(5)} per question · ${at(ran.map((r) => r.seconds), 0.5).toFixed(1)}s typical, ${at(ran.map((r) => r.seconds), 0.95).toFixed(1)}s slow (p95)${all.length > ran.length ? ` · ${all.length - ran.length} FAILED TO RUN` : ""}`);
  console.log(`   ${at(ran.map((r) => wordsIn(r.answer)), 0.5)} words typical, ${at(ran.filter((r) => r.case.category === "lookup").map((r) => wordsIn(r.answer)), 0.5)} for a simple lookup`);
  console.log("   " + categories.map((k) => `${k} ${ran.filter((r) => r.case.category === k && r.pass).length}/${ran.filter((r) => r.case.category === k).length}`).join(" · "));
  for (const r of ran.filter((x) => !x.pass)) console.log(`   ✗ ${r.case.id}${trials > 1 ? ` #${r.trial}` : ""}: ${r.checks.filter((c) => !c.pass).map((c) => `${c.name} (${c.note})`).join("; ")}`);
  for (const e of new Set(all.filter((r) => r.error).map((r) => r.error))) console.log(`   ! ${e}`);
}
console.log(`\nSpent $${spent.toFixed(4)}, of which the judge $${judgeCost.toFixed(4)}${skipped ? ` · STOPPED at --max-cost, ${skipped} not run` : ""}`);

const dir = new URL("./runs/", import.meta.url);
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
const order = [...results].sort((a, b) => a.name.localeCompare(b.name) || a.case.id.localeCompare(b.case.id) || a.trial - b.trial);
writeFileSync(new URL(`${stamp}.json`, dir), JSON.stringify(order.map(({ case: c, ...r }) => ({ id: c.id, category: c.category, question: c.question, ...r })), null, 1));
writeFileSync(
  new URL(`${stamp}.md`, dir),
  order
    .map((r) => `## ${r.pass ? "✓" : "✗"} ${r.case.id} · ${r.name} #${r.trial}\n\n**Q:** ${r.case.question}\n\n**Tools:** ${JSON.stringify(r.steps)}\n\n**A:** ${r.error ? `(error) ${r.error}` : r.answer}\n\n${r.checks.map((c) => `- ${c.pass ? "✓" : "✗"} ${c.name}${c.note ? `: ${c.note}` : ""}`).join("\n")}\n`)
    .join("\n"),
);
console.log(`Every answer: evals/assistant/runs/${stamp}.md`);
process.exit(0);
