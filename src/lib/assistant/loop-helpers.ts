// Pure helpers for the agent loop (no network, no database), so they can be tested.

import type Anthropic from "@anthropic-ai/sdk";

type Block = Anthropic.Beta.Messages.BetaContentBlock;
type ToolUse = Anthropic.Beta.Messages.BetaToolUseBlock;

// Blocks the model produced before a server-side fallback that must NOT be sent
// back: the model that wrote them declined and another model took over.
const DROP_BEFORE_FALLBACK = new Set(["thinking", "redacted_thinking", "tool_use"]);

// Split one assistant response into:
//   echo     - the content to append to the history for the next request;
//   toolUses - the tool calls to run.
// Without a fallback this is simply (all content, all tool_use blocks). With a
// `fallback` block, thinking and tool calls before the LAST fallback are left
// out (only the model after it is "live"); the fallback block itself stays where
// it is, because the API checks its position.
export function splitResponse(content: Block[]): { echo: Block[]; toolUses: ToolUse[] } {
  const last = content.findLastIndex((b) => b.type === "fallback");
  const echo = content.filter((b, i) => i > last || !DROP_BEFORE_FALLBACK.has(b.type));
  const toolUses = content.filter((b, i): b is ToolUse => i > last && b.type === "tool_use");
  return { echo, toolUses };
}

// The visible answer: all text blocks in order. After a mid-answer fallback the
// second model continues the first one's text, so joining them reads as one.
export function answerText(content: Block[]): string {
  return content
    .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}
