import { describe, expect, it } from "vitest";
import { runAssistant } from "@/lib/assistant/agent";
import type { AssistantProvider, ModelTurn, ToolResult } from "@/lib/assistant/providers/types";

const usage = { inputTokens: 100, outputTokens: 10, cacheReadTokens: 0 };
const turn = (t: Partial<ModelTurn>): ModelTurn => ({
  stop: "end_turn",
  text: "",
  toolCalls: [],
  usage,
  model: "fake-1",
  ...t,
});

// A provider that replays scripted turns and records what the loop sent back.
function scripted(turns: ModelTurn[]) {
  const sent: ToolResult[][] = [];
  const provider: AssistantProvider = {
    name: "gemini",
    model: "fake-1",
    isConfigured: () => true,
    start: () => {
      let i = 0;
      return {
        next: async () => turns[Math.min(i++, turns.length - 1)],
        addToolResults: (r) => void sent.push(r),
      };
    },
  };
  return { provider, sent };
}

const call = (id: string, month: number) => ({ id, name: "get_sales_summary", input: { year: 2026, month } });

describe("runAssistant", () => {
  it("runs parallel tool calls, sends every result back at once, then answers", async () => {
    const { provider, sent } = scripted([
      turn({ stop: "tool_use", toolCalls: [call("a", 11), call("b", 12)] }),
      turn({ text: "Desember naik 10%." }),
    ]);
    const runTool = async (_name: string, input: unknown) => ({ ok: true as const, result: input });

    const r = await runAssistant("Bandingkan Nov dan Des", { provider, runTool });

    expect(r.answer).toBe("Desember naik 10%.");
    expect(r.stopReason).toBe("end_turn");
    expect(r.steps).toHaveLength(2);
    expect(sent).toHaveLength(1);
    expect(sent[0].map((x) => x.call.id)).toEqual(["a", "b"]);
    expect(r.usage.inputTokens).toBe(200);
  });

  it("passes tool errors back to the model instead of failing", async () => {
    const { provider, sent } = scripted([
      turn({ stop: "tool_use", toolCalls: [call("a", 13)] }),
      turn({ text: "Bulan tidak valid." }),
    ]);
    const runTool = async () => ({ ok: false as const, error: "Argumen tidak valid" });

    const r = await runAssistant("Bulan 13?", { provider, runTool });

    expect(sent[0][0]).toMatchObject({ ok: false, error: "Argumen tidak valid" });
    expect(r.steps[0].ok).toBe(false);
  });

  it("never runs a tool call that was cut off by the output limit", async () => {
    const { provider } = scripted([turn({ stop: "max_tokens", toolCalls: [call("a", 12)] })]);
    let ran = false;
    const runTool = async () => ((ran = true), { ok: true as const, result: null });

    const r = await runAssistant("?", { provider, runTool });

    expect(ran).toBe(false);
    expect(r.stopReason).toBe("max_tokens");
  });

  it("answers politely on a refusal", async () => {
    const { provider } = scripted([turn({ stop: "refusal" })]);
    const r = await runAssistant("?", { provider });
    expect(r.stopReason).toBe("refusal");
  });

  it("stops after the step limit", async () => {
    const { provider } = scripted([turn({ stop: "tool_use", toolCalls: [call("a", 1)] })]);
    const runTool = async () => ({ ok: true as const, result: {} });
    const r = await runAssistant("loop", { provider, runTool });
    expect(r.stopReason).toBe("max_steps");
    expect(r.steps).toHaveLength(8);
  });
});
