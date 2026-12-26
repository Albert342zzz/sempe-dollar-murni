// Reads the made-up nota photos with the app's own code and reports how often
// the draft is right, and how often it is wrong without saying so.
//
//   pnpm eval:nota                                Claude Haiku, every photo once
//   pnpm eval:nota --models haiku,sonnet --trials 2
//   pnpm eval:nota --only messy                   one kind, or one id
//   pnpm eval:nota --private                      real photos in private/nota-photos/
//                                                 (answers.json there: same shape as notas.ts)
//
// It calls a paid API; --max-cost (default 0.5 dollar) stops the run.
import "../../scripts/load-env.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { draftFromPhoto, type PhotoCatalog } from "../../src/lib/nota-photo/check";
import { preparePhoto } from "../../src/lib/nota-photo/prepare";
import { readNotaPhoto, type PhotoEffort } from "../../src/lib/nota-photo/read";
import { gradeDraft, type Grade } from "./grade";
import { FLAVORS, notas as madeUp, PRICES, SHOPS, SIZES, TODAY, type Nota } from "./notas";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const names = (arg("models") ?? "haiku").split(",");
const trials = Number(arg("trials") ?? 1);
const maxCost = Number(arg("max-cost") ?? 0.5);
const only = arg("only");
const isPrivate = process.argv.includes("--private");
const base = isPrivate ? new URL("../../private/nota-photos/", import.meta.url) : new URL("./photos/", import.meta.url);
type PrivateSet = { today: string; shops: string[]; prices: Record<string, number>; notas: Nota[] };
const own: PrivateSet | null = isPrivate ? JSON.parse(readFileSync(new URL("answers.json", base), "utf8")) : null;
const chosen = (own?.notas ?? madeUp).filter((n) => !only || n.kind === only || n.id === only);
const prices = own?.prices ?? PRICES;

const catalog: PhotoCatalog = {
  flavors: FLAVORS.map((name) => ({ id: name, name })),
  sizes: SIZES,
  customers: own?.shops ?? SHOPS,
  priceOf: (_flavor, size) => prices[size] ?? 0,
  today: own?.today ?? TODAY,
};

const MODELS: Record<string, { id: string; price: [number, number] }> = {
  haiku: { id: "claude-haiku-5-5", price: [0.1, 0.5] },
  sonnet: { id: "claude-sonnet-5-5", price: [2, 10] },
};

type Result = { name: string; id: string; kind: string; trial: number; error?: string; grade?: Grade; reading?: unknown; warnings?: unknown; seconds: number; cost: number; tokens: [number, number] };
let spent = 0;

async function runOne(name: string, n: Nota, trial: number): Promise<Result> {
  const [short, effort] = name.split(":");
  const model = MODELS[short];
  if (!model) throw new Error(`Unknown model ${name}`);
  const started = Date.now();
  try {
    const jpeg = await preparePhoto(readFileSync(new URL(`${n.id}.jpg`, base)));
    const r = await readNotaPhoto(jpeg, { flavors: FLAVORS, sizes: SIZES }, { model: model.id, effort: effort as PhotoEffort | undefined });
    const cost = (r.inputTokens * model.price[0] + r.outputTokens * model.price[1]) / 1e6;
    spent += cost;
    const draft = r.reading.isNota ? draftFromPhoto(r.reading, catalog) : null;
    return { name, id: n.id, kind: n.kind, trial, grade: gradeDraft(n, draft), reading: r.reading, warnings: draft && { general: draft.warnings, rows: draft.rowWarnings }, seconds: (Date.now() - started) / 1000, cost, tokens: [r.inputTokens, r.outputTokens] };
  } catch (e) {
    return { name, id: n.id, kind: n.kind, trial, error: String((e as Error).message).slice(0, 250), seconds: 0, cost: 0, tokens: [0, 0] };
  }
}

const results: Result[] = [];
await Promise.all(
  names.map(async (name) => {
    const queue = Array.from({ length: trials }, (_, t) => chosen.map((n) => ({ n, trial: t + 1 }))).flat();
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        for (let next = queue.shift(); next && spent < maxCost; next = queue.shift()) results.push(await runOne(name, next.n, next.trial));
      }),
    );
  }),
);

const at = (list: number[], q: number) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] ?? 0;
console.log(`\n${chosen.length} photos x ${trials}\n`);
for (const name of names) {
  const all = results.filter((r) => r.name === name);
  const ran = all.filter((r): r is Result & { grade: Grade } => !!r.grade);
  const pct = (n: number, of: number) => `${n}/${of} (${((n / (of || 1)) * 100).toFixed(0)}%)`;
  const total = (f: (g: Grade) => number) => ran.reduce((s, r) => s + f(r.grade), 0);
  console.log(`${name}: whole nota right ${pct(ran.filter((r) => !r.grade.wrong.length).length, ran.length)} · lines right ${pct(total((g) => g.linesRight), total((g) => g.linesAll))} · SILENT mistakes ${pct(ran.filter((r) => r.grade.silent.length).length, ran.length)}`);
  console.log(`   warnings missed ${ran.filter((r) => r.grade.missedWarning).length} · needless warnings on ${ran.filter((r) => r.grade.falseAlarm.length).length} notas · $${(ran.reduce((s, r) => s + r.cost, 0) / (ran.length || 1)).toFixed(5)} per photo · ${at(ran.map((r) => r.seconds), 0.5).toFixed(1)}s typical, ${at(ran.map((r) => r.seconds), 0.95).toFixed(1)}s slow (p95)`);
  const kinds = [...new Set(chosen.map((n) => n.kind))];
  console.log("   right by kind: " + kinds.map((k) => `${k} ${ran.filter((r) => r.kind === k && !r.grade.wrong.length).length}/${ran.filter((r) => r.kind === k).length}`).join(" · "));
  for (const r of ran.filter((x) => x.grade.notes.length)) console.log(`   ${r.grade.silent.length || r.grade.missedWarning ? "✗" : "△"} ${r.id}${trials > 1 ? ` #${r.trial}` : ""}: ${r.grade.notes.join("; ")}`);
  for (const r of ran.filter((x) => x.grade.falseAlarm.length)) console.log(`   ~ ${r.id}: needless warning about ${r.grade.falseAlarm.join(", ")}`);
  for (const e of new Set(all.filter((r) => r.error).map((r) => `${r.id}: ${r.error}`))) console.log(`   ! ${e}`);
}
console.log(`\nSpent $${spent.toFixed(4)}`);
const dir = isPrivate ? new URL("runs/", base) : new URL("./runs/", import.meta.url);
mkdirSync(dir, { recursive: true });
const file = new URL(`${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.json`, dir);
writeFileSync(file, JSON.stringify(results.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)), null, 1));
console.log(`Every reading: ${file.pathname.slice(file.pathname.indexOf(isPrivate ? "/private" : "/evals") + 1)}`);
