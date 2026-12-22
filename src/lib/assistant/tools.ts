// The admin assistant's tools: what the model is allowed to do.
//
// Each tool has ONE zod schema. It is used twice:
//   1. turned into JSON Schema, so Claude knows which arguments to send;
//   2. to validate what Claude actually sent, before anything runs.
// Model output is untrusted input, exactly like a form field from a browser.

import { z } from "zod";
import { getSalesSummary } from "@/lib/assistant/sales-summary";
import type { ToolSpec } from "@/lib/assistant/providers/types";

type AssistantTool<S extends z.ZodObject> = {
  name: string;
  description: string;
  input: S;
  run: (input: z.infer<S>) => Promise<unknown>;
};

const defineTool = <S extends z.ZodObject>(tool: AssistantTool<S>) => tool;

const salesSummary = defineTool({
  name: "get_sales_summary",
  description:
    "Ringkasan penjualan untuk satu bulan atau satu tahun penuh: total rupiah, total pcs, " +
    "jumlah nota, piutang yang belum dibayar, 5 rasa terlaris dan penjualan per ukuran. " +
    "Isi month untuk satu bulan; kosongkan month untuk satu tahun. " +
    "Untuk membandingkan dua periode, panggil tool ini sekali per periode. " +
    "found=false berarti belum ada data penjualan di periode itu.",
  input: z.object({
    year: z.number().int().min(2020).max(2100).describe("Tahun, misalnya 2027"),
    month: z.number().int().min(1).max(12).optional().describe("Bulan 1-12; kosongkan untuk setahun"),
  }),
  run: (input) => getSalesSummary(input),
});

const TOOLS = [salesSummary];

function jsonSchema(schema: z.ZodObject): Record<string, unknown> {
  // toJSONSchema adds a "$schema" URL the APIs don't need.
  const { $schema: _unused, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _unused;
  return json;
}

// Provider-neutral tool list (JSON Schema). Each provider adapter converts it
// to its own format. Order is fixed, so the request prefix stays identical
// between calls (prompt caching is a prefix match).
export const toolSpecs: ToolSpec[] = TOOLS.map((t) => ({
  name: t.name,
  description: t.description,
  parameters: jsonSchema(t.input),
}));

export type ToolOutcome = { ok: true; result: unknown } | { ok: false; error: string };

// Validate, then run. Never throws: a failure goes back to Claude as an error
// tool_result, so it can fix its arguments or explain the problem.
export async function runTool(name: string, rawInput: unknown): Promise<ToolOutcome> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { ok: false, error: `Tool tidak dikenal: ${name}` };

  const parsed = tool.input.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Argumen tidak valid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    };
  }

  try {
    return { ok: true, result: await tool.run(parsed.data) };
  } catch (err) {
    console.error(`[assistant] tool ${name} failed`, err);
    return { ok: false, error: "Gagal mengambil data dari database." };
  }
}
