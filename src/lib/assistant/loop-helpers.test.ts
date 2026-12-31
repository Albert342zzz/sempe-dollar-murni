import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { answerText, splitResponse } from "@/lib/assistant/loop-helpers";

type Block = Anthropic.Beta.Messages.BetaContentBlock;
const b = (x: object) => x as Block;

const thinking = b({ type: "thinking", thinking: "", signature: "s" });
const text = (t: string) => b({ type: "text", text: t, citations: null });
const tool = (id: string) => b({ type: "tool_use", id, name: "get_sales_summary", input: { year: 2027 } });
const fallback = b({ type: "fallback", from: { model: "a" }, to: { model: "b" } });

describe("splitResponse", () => {
  it("echoes everything and runs every tool call when there is no fallback", () => {
    const content = [thinking, text("Sebentar"), tool("t1"), tool("t2")];
    const { echo, toolUses } = splitResponse(content);
    expect(echo).toEqual(content);
    expect(toolUses.map((t) => t.id)).toEqual(["t1", "t2"]);
  });

  it("drops thinking and tool calls before the last fallback, keeping the fallback block in place", () => {
    const content = [thinking, text("Sebentar"), tool("old"), fallback, thinking, tool("new")];
    const { echo, toolUses } = splitResponse(content);
    expect(echo).toEqual([text("Sebentar"), fallback, thinking, tool("new")]);
    expect(toolUses.map((t) => t.id)).toEqual(["new"]);
  });
});

describe("answerText", () => {
  it("joins text blocks and ignores the rest", () => {
    expect(answerText([thinking, text("Total "), fallback, text("Rp 500.000 ")])).toBe("Total Rp 500.000");
  });
});
