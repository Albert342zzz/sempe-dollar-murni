// One row per use of an AI feature (table AiCall), for /admin/ai.
//
// - Written after the response is sent, so logging never makes anyone wait,
//   and a failed write never breaks the feature.
// - What visitors type in the public chat is not stored, only the numbers.
// - The admin assistant's questions and answers are stored, because a wrong
//   answer can only be understood by reading it. They are erased after 90 days,
//   and never stored in demo mode, where every visitor sees the same page.

import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isDemoMode } from "@/lib/demo/guard";
import { costUsd } from "@/lib/ai/prices";
import { TEXT_DAYS, type CallStatus, type Feature } from "@/lib/ai/stats";

export type AiCallEntry = {
  id?: string; // set when the browser refers to the call later (rating, photo outcome)
  feature: Feature;
  provider: string;
  model: string;
  status: CallStatus;
  error?: string;
  ms: number;
  inputTokens?: number;
  outputTokens?: number;
  question?: string;
  answer?: string;
  steps?: unknown[];
};

// Kind of failure, without the provider's message (it can quote the request).
export function errorKind(err: unknown): string {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  if (typeof status === "number") return status >= 500 ? "unavailable" : `http_${status}`;
  return "other";
}

async function write({ id, question, answer, steps, ...e }: AiCallEntry) {
  const text = e.feature === "assistant" && !isDemoMode();
  await prisma.aiCall.create({
    data: {
      ...e,
      id: id ?? crypto.randomUUID(),
      costUsd: costUsd(e.provider, e.model, e.inputTokens ?? 0, e.outputTokens ?? 0),
      ...(text ? { question: question?.slice(0, 1000), answer: answer?.slice(0, 8000), steps: (steps ?? []) as Prisma.InputJsonValue } : {}),
    },
  });
  if (text) {
    await prisma.aiCall.updateMany({
      where: { createdAt: { lt: new Date(Date.now() - TEXT_DAYS * 86_400_000) }, question: { not: null } },
      data: { question: null, answer: null },
    });
  }
}

export function logAiCall(entry: AiCallEntry) {
  try {
    after(() => write(entry).catch((err) => console.error("[ai-log] not saved", err)));
  } catch {
    // Not inside a request (a script or a test): there is nothing to monitor.
  }
}
