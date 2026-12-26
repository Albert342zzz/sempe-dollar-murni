// One small gateway for the simple AI features: the public chat ("Mbak
// Sempe"), the flavor recommender, and the report / trend / production
// narratives. (The admin assistant has its own agent loop: lib/assistant.)
//
// Provider, by env AI_PROVIDER:
//   "anthropic"  Claude (paid, ANTHROPIC_API_KEY), model AI_MODEL (default Claude Haiku 5.5)
//   "gemini"     Google Gemini free tier (GEMINI_API_KEY), the old behaviour
//   unset        gemini, so nothing changes until AI_PROVIDER is set
//   other        off (logged), so a typo never sends data to the free tier
// USE_AI_INSIGHT=false turns off the recommender and the narratives, as
// before; the public chat ignores it.
//
// Cost: every job is short text, so it runs on the cheapest model with a low
// effort level and a daily ceiling per job (counted per server instance, so
// the real cap on spend is the Claude Console limit). When the ceiling is reached, the
// AI is off, or the model declines, the functions return null (or end the
// stream) and each feature falls back to its template / keyword answer.

import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { rateLimit } from "@/lib/rate-limit";
import { errorKind, logAiCall } from "@/lib/ai/log";
import type { CallStatus } from "@/lib/ai/stats";

export type TextJob = "chat" | "recommend" | "insight";
export type TextMessage = { role: "user" | "assistant"; content: string };
type Input = { system?: string; prompt?: string; messages?: TextMessage[] };

// Claude Haiku 5.5: the cheapest current Claude ($0.10 / $0.50 per million
// input / output tokens), plenty for these short texts.
export const DEFAULT_CLAUDE_MODEL = "claude-haiku-5-5";
const GEMINI_MODEL = "gemini-2.5-flash";

// Per job: output ceiling (thinking counts toward it, so leave room), how hard
// the model thinks (Haiku 5.5's default is "medium"), and a daily ceiling.
export const JOBS: Record<TextJob, { maxTokens: number; effort: "low" | "medium"; perDay: number }> = {
  chat: { maxTokens: 2048, effort: "low", perDay: 500 }, // public, answers fast
  recommend: { maxTokens: 1024, effort: "low", perDay: 300 }, // public, two or three flavors
  insight: { maxTokens: 2048, effort: "medium", perDay: 200 }, // admin, a few sentences with numbers
};

export type Provider = "anthropic" | "gemini";

let warned = false;

export function textProvider(
  job: TextJob,
  env: Record<string, string | undefined> = process.env,
): Provider | null {
  if (job !== "chat" && env.USE_AI_INSIGHT === "false") return null; // the old switch, never for the chat
  const want = env.AI_PROVIDER?.trim().toLowerCase();
  if (want === "anthropic" || want === "claude") return env.ANTHROPIC_API_KEY ? "anthropic" : null;
  if (want && want !== "gemini") {
    if (!warned) console.error(`[ai] unknown AI_PROVIDER "${want}"; AI is off`);
    warned = true;
    return null;
  }
  return env.GEMINI_API_KEY || env.GOOGLE_API_KEY ? "gemini" : null;
}

const withinDailyLimit = (job: TextJob) => rateLimit(`ai-day:${job}`, JOBS[job].perDay, 24 * 60 * 60 * 1000).ok;

let claude: Anthropic | null = null;
const anthropic = () => (claude ??= new Anthropic());
let google: GoogleGenAI | null = null;
const gemini = () => (google ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY }));

const claudeModel = () => process.env.AI_MODEL?.trim() || DEFAULT_CLAUDE_MODEL;
const asMessages = (i: Input): TextMessage[] => i.messages ?? [{ role: "user", content: i.prompt ?? "" }];

// Claude wants the conversation to open with the user, so the chat's greeting
// (and anything else before the first question) is left out.
export function fromFirstUser(messages: TextMessage[]): TextMessage[] {
  const first = messages.findIndex((m) => m.role === "user");
  return first < 0 ? [] : messages.slice(first);
}

function claudeRequest(job: TextJob, input: Input) {
  return {
    model: claudeModel(),
    max_tokens: JOBS[job].maxTokens,
    ...(input.system ? { system: input.system } : {}),
    messages: fromFirstUser(asMessages(input)),
    // Haiku 5.5 thinks adaptively; a low effort keeps it short and cheap.
    output_config: { effort: JOBS[job].effort },
  };
}

function geminiConfig(job: TextJob, system?: string) {
  return {
    ...(system ? { systemInstruction: system } : {}),
    maxOutputTokens: Math.min(JOBS[job].maxTokens, 1024),
    thinkingConfig: { thinkingBudget: 0 },
  };
}

const geminiContents = (i: Input) =>
  asMessages(i).map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));

// Times one call; `end` writes it to the AI log (/admin/ai), numbers only.
function startLog(job: TextJob, provider: Provider) {
  const started = Date.now();
  const call = { feature: job, provider, model: provider === "anthropic" ? claudeModel() : GEMINI_MODEL, inputTokens: 0, outputTokens: 0 };
  return {
    claudeUsage(u: { input_tokens: number; output_tokens: number }) {
      call.inputTokens = u.input_tokens;
      call.outputTokens = u.output_tokens;
    },
    geminiUsage(u?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }) {
      if (!u) return;
      call.inputTokens = u.promptTokenCount ?? 0;
      call.outputTokens = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
    },
    end: (status: CallStatus, error?: string) => logAiCall({ ...call, status, error, ms: Date.now() - started }),
  };
}
const statusOf = (stop: string | null): CallStatus => (stop === "refusal" ? "refusal" : stop === "max_tokens" ? "cut" : "ok");

// One whole answer, or null when the AI is off, over its daily ceiling,
// declined, or failed (the error is logged).
export async function generateText(job: TextJob, input: Input): Promise<string | null> {
  const provider = textProvider(job);
  if (!provider || !withinDailyLimit(job)) return null;
  const log = startLog(job, provider);
  try {
    if (provider === "anthropic") {
      const msg = await anthropic().messages.create(claudeRequest(job, input));
      log.claudeUsage(msg.usage);
      log.end(statusOf(msg.stop_reason));
      // A safety decline carries no usable text (Haiku has no server-side fallback).
      if (msg.stop_reason === "refusal") return null;
      const text = msg.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      return text || null;
    }
    const res = await gemini().models.generateContent({
      model: GEMINI_MODEL,
      contents: geminiContents(input),
      config: geminiConfig(job, input.system),
    });
    log.geminiUsage(res.usageMetadata);
    log.end("ok");
    return res.text?.trim() || null;
  } catch (err) {
    log.end("error", errorKind(err));
    console.error(`[ai] ${job} (${provider}) failed`, err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : err);
    return null;
  }
}

// The answer as it is written, piece by piece. Ends without text when the AI
// is off or over its ceiling; errors (and a cut-off answer) are thrown, so the
// caller can say sorry.
export async function* streamText(job: TextJob, input: Input): AsyncGenerator<string> {
  const provider = textProvider(job);
  if (!provider || !withinDailyLimit(job)) return;
  const log = startLog(job, provider);
  // Stays "stopped" when the visitor leaves and nobody reads on.
  let status: CallStatus = "stopped";
  let error: string | undefined;
  try {
    if (provider === "anthropic") {
      const stream = anthropic().messages.stream(claudeRequest(job, input));
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
      }
      // A decline or the token ceiling cuts the answer off; throw so the caller
      // adds its sorry message instead of leaving half a sentence.
      const { stop_reason, usage } = await stream.finalMessage();
      log.claudeUsage(usage);
      status = statusOf(stop_reason);
      if (status !== "ok") throw new Error(`[ai] ${job} stream stopped: ${stop_reason}`);
      return;
    }
    const res = await gemini().models.generateContentStream({
      model: GEMINI_MODEL,
      contents: geminiContents(input),
      config: geminiConfig(job, input.system),
    });
    for await (const chunk of res) {
      log.geminiUsage(chunk.usageMetadata);
      if (chunk.text) yield chunk.text;
    }
    status = "ok";
  } catch (err) {
    if (status === "stopped") [status, error] = ["error", errorKind(err)];
    throw err;
  } finally {
    log.end(status, error);
  }
}
