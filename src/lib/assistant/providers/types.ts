// The contract between the agent loop and an AI provider (Claude, Gemini, ...).
//
// The loop in agent.ts only speaks these types. Each provider adapter
// translates them to its own SDK and keeps the conversation history in its
// own native format, because both APIs require parts of a model reply
// (thinking blocks, thought signatures) to be sent back exactly as received.
// Adding a provider = writing one adapter; tools, prompt and loop stay as-is.

export type ProviderName = "anthropic" | "gemini";

// A tool as every provider understands it: JSON Schema is the common format.
export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

// An earlier question or answer in the same chat, as plain text. Earlier tool
// calls aren't replayed: the answers already carry the numbers that matter.
export type ChatTurn = { role: "user" | "assistant"; text: string };

export type ToolCall = { id: string; name: string; input: unknown };

export type ToolResult =
  | { call: ToolCall; ok: true; output: unknown }
  | { call: ToolCall; ok: false; error: string };

export type Usage = { inputTokens: number; outputTokens: number; cacheReadTokens: number };

export type ModelTurn = {
  // Why the model stopped, normalized across providers.
  stop: "end_turn" | "tool_use" | "refusal" | "max_tokens";
  text: string;
  toolCalls: ToolCall[];
  usage: Usage;
  // The model that actually answered (can differ after a server-side fallback).
  model: string;
};

export interface ProviderSession {
  /** Send the conversation so far to the model and return its reply. */
  next(): Promise<ModelTurn>;
  /** Append the results of the tool calls from the last reply. */
  addToolResults(results: ToolResult[]): void;
}

export interface AssistantProvider {
  name: ProviderName;
  model: string;
  /** Has the API key it needs. */
  isConfigured(): boolean;
  start(input: { system: string[]; tools: ToolSpec[]; history: ChatTurn[]; question: string }): ProviderSession;
}

// Provider failures, normalized so the API route needs no provider SDK.
export class ProviderError extends Error {
  constructor(
    readonly kind: "rate_limit" | "auth" | "unavailable",
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
