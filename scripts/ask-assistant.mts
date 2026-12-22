// Ask the admin assistant from the terminal, without the web UI:
//   pnpm assistant "Berapa penjualan bulan ini dibanding bulan lalu?"
// Uses the database, ASSISTANT_PROVIDER and the provider's API key from .env.dev
// (the demo database locally). With a paid provider every run costs money.
import "./load-env.mjs";
import { assistantProvider, runAssistant } from "../src/lib/assistant/agent";

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: pnpm assistant "pertanyaan"');
  process.exit(1);
}
const provider = assistantProvider();
if (!provider) {
  console.error('Set ASSISTANT_PROVIDER ("gemini" or "anthropic") and that provider\'s API key in .env.dev');
  process.exit(1);
}

const started = Date.now();
const r = await runAssistant(question, { provider });
for (const s of r.steps) console.log(`  tool ${s.tool}(${JSON.stringify(s.input)}) ${s.ok ? "ok" : "ERROR"}`);
console.log(`\n${r.answer}\n`);
console.log(
  `[${r.stopReason}] ${r.provider}/${r.model}, ${((Date.now() - started) / 1000).toFixed(1)}s, ` +
    `tokens in=${r.usage.inputTokens} out=${r.usage.outputTokens} cached=${r.usage.cacheReadTokens}`,
);
process.exit(0);
