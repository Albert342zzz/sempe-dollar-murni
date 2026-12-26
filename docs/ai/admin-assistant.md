# Admin Assistant (AI agent with tool calling)

An assistant inside the admin panel that answers questions about the business
("How did sales do this month compared to last month?", "Which flavors sell
best in 500gr?") by calling typed tools against the real database, and, in a
later stage, prepares changes (a receipt, a payment) that the admin approves
before anything is written.

Status: **Stage 0**. One read-only tool, an API route, and a CLI.

## Why an agent, and why this shape

The admin pages already show every number. What they can't do is answer a
question that spans several pages, or compare periods on request. An agent
fits because the steps aren't known in advance: one question needs one tool
call, another needs three.

Two rules shape the whole design:

1. **Code computes, the model explains.** The model never adds up rupiah from
   memory. Every number in an answer comes from a tool result that runs the
   same aggregation code as the report pages (`aggregate()` in
   `src/lib/sales-parser.ts`). The model's job is to pick the tools, read the
   results and explain them.
2. **The model's output is untrusted input.** Tool arguments from the model
   are validated with the same zod schema that describes them, exactly like a
   form submitted from a browser. Write tools (Stage 3) never run without
   the admin's explicit approval.

## Architecture

```
Admin UI / CLI
   |  POST /api/admin/assistant { question }
   v
Route handler  -- admin session check, per-IP + daily limits, input validation
   |
   v
Agent loop (src/lib/assistant/agent.ts)          provider-neutral
   |   1. session.next()  -------->  Provider adapter  -->  Claude | Gemini
   |   2. <--------  ModelTurn { stop, text, toolCalls, usage }
   |   3. validate args (zod) -> run tools -> session.addToolResults()
   |   4. repeat (max 8 model calls)
   v
Tools (src/lib/assistant/tools.ts)  ->  Prisma  ->  Postgres
```

| File | Role |
| --- | --- |
| `src/lib/assistant/agent.ts` | The loop: stop-reason handling, tool execution, limits, instructions |
| `src/lib/assistant/tools.ts` | Tool registry: one zod schema per tool, JSON Schema generation, validation |
| `src/lib/assistant/sales-summary.ts` | `get_sales_summary`: pure `summarize()` + database loader |
| `src/lib/assistant/providers/types.ts` | The contract between the loop and a provider |
| `src/lib/assistant/providers/anthropic.ts` | Claude adapter (Messages API, streaming, server-side fallback) |
| `src/lib/assistant/providers/gemini.ts` | Gemini adapter (function calling, thought signatures) |
| `src/lib/assistant/providers/index.ts` | Picks the provider from `ASSISTANT_PROVIDER` |
| `src/lib/assistant/loop-helpers.ts` | Pure Claude helpers (fallback handling, answer text) |
| `src/app/api/admin/assistant/route.ts` | HTTP entry point |
| `scripts/ask-assistant.mts` | `pnpm assistant "question"` for trying it from a terminal |

## Key decisions

**Provider adapters behind one small interface.** The loop asks a session
for the next model turn and hands it tool results; it never sees an SDK type.
Each adapter keeps the conversation in its provider's native format, because
both APIs require parts of a reply to be sent back unchanged: Claude's
thinking blocks and fallback markers, Gemini's thought signatures. Switching
providers is configuration (`ASSISTANT_PROVIDER`, `ASSISTANT_MODEL`). Adding
one means writing one adapter of about 100 lines. Tools, instructions, the
loop and the tests stay as they are. The loop's tests run against a scripted
fake provider, so they need no network and no API key.

**Each provider's official SDK, with a hand-written loop.** Every step is
visible. Three alternatives were considered:

- *Vercel AI SDK (`ToolLoopAgent`).* It also abstracts providers, but hides
  the loop. The loop needs custom control in Stage 3 (pause before a write
  tool, wait for approval, resume), and writing the adapters shows the
  differences between the providers instead of hiding them.
- *Anthropic's Tool Runner.* Less code, but it is a beta helper, it works
  only for Claude, and approval flows are easier in a manual loop.
- *Claude Managed Agents.* Anthropic would host the loop and a sandbox. That
  doesn't fit: the tools need direct access to this app's database, the
  agent needs no sandbox, and owning the loop is part of the point of the
  project.

**Models: Gemini on the demo, Claude Haiku for real data.**
- The demo uses `gemini-3.5-flash` on the free tier. It costs nothing, and
  its data terms don't matter for fake data.
- Real data goes to `claude-haiku-5-5` with `effort: "medium"`. Choosing
  tools and explaining their numbers is a small task. Haiku 5.5 costs
  $0.10 / $0.50 per million input/output tokens, roughly $0.001 per
  question, against about $0.05 on Opus 5.5.
- `ASSISTANT_MODEL` switches to `claude-sonnet-5-5` or `claude-opus-5-5`
  without a code change. The [evals](evals.md) show that a bigger
  model isn't needed so far.

**Claude: streaming + `finalMessage()`.** The request streams, which avoids HTTP
timeouts on long answers. Stage 1 will forward the text to the UI as it
arrives. Tools set `eager_input_streaming: true`, so the API doesn't
validate their arguments; `runTool()` always validates them anyway.

**Server-side fallback on Claude (`fallbacks: "default"`, Sonnet/Opus only).**
If a safety classifier declines a request, the API retries it on the
recommended fallback model within the same call. The adapter then leaves the
declining model's thinking blocks and tool calls out of the history it sends
back (`splitResponse()`). Haiku 5.5 has no fallback model, so the parameter
isn't sent on Haiku, and a refusal simply returns a polite answer.

**Gemini specifics.** Function calls may come without an `id`. The adapter
makes one up for the loop but leaves it out of the `functionResponse`. The
model's message goes back into the history unchanged, so its thought
signatures survive. Results are sent as `{ output }` or `{ error }`. A
`MALFORMED_FUNCTION_CALL` finish gets one retry. Safety finish reasons map to
`refusal`.

**Stop reasons are normalized and checked before content.** Each adapter
maps its provider's reasons to `end_turn`, `tool_use`, `refusal` or
`max_tokens`. A refusal gets a polite answer. A tool call cut off by the
output limit never runs. A turn without tool calls is the final answer.

**Parallel tool calls.** When the model asks for two periods at once, both
tools run concurrently, and all results go back in a single message.

## Safety and cost controls

| Risk | Control |
| --- | --- |
| Non-admins using the assistant | Admin session required (`isAdmin()`) |
| Public demo visitors using up the quota or budget | Demo login is open, so the demo allows 10 questions per IP per hour (30 elsewhere), plus a daily cap for everyone (`ASSISTANT_DAILY_LIMIT`, default 100), plus a spend limit in the Claude Console for the paid provider |
| Real data going to a free tier | `ASSISTANT_PROVIDER` must be set explicitly; it never defaults to Gemini just because `GEMINI_API_KEY` exists (the public chat uses it) |
| Runaway loops | At most 8 model calls per question |
| Invented numbers | Instructions forbid numbers that don't come from tools; the [evals](evals.md) check every amount and receipt count |
| Prompt injection through data (shop names, notes) | Instructions treat tool results as data; read-only tools; write tools need approval |
| Bad tool arguments | zod validation; failures go back to the model as `is_error` results |
| Secrets in a public repo | API keys only in `.env.dev` (local) / Vercel env; `.env.example` holds placeholders |
| Raw API errors reaching users | Adapters map SDK errors to `ProviderError` (rate limit, auth, unavailable); the route returns short messages and logs the details |

The in-memory rate limiter is per server instance (see `src/lib/rate-limit.ts`).
That stops the realistic abuse case. The Console spend limit is the hard
ceiling.

**Data sent to the API.** Stage 0 sends aggregate numbers and flavor/size
labels only, no shop names. Later tools will include shop names, because
"which shops still owe money" is a core question. That is why real data
goes to the paid Claude API and only the demo uses the Gemini free tier.

## Environments

One codebase. Demo and production differ only in configuration:

| | Demo | Production |
| --- | --- | --- |
| Database | demo Supabase (fake data) | real Supabase |
| `ASSISTANT_PROVIDER` | `gemini` (free tier) | `anthropic` (Claude, paid) |
| API key | `GEMINI_API_KEY` (already used by the public chat) | `ANTHROPIC_API_KEY` |
| Per-IP limit | 10/hour | 30/hour |
| Write tools (Stage 3) | allowed (demo data is reset nightly) | allowed with approval |

Every stage is built and tested on the demo first.

## Stages

0. **Foundation** (this change). The loop, Claude and Gemini adapters,
   `get_sales_summary`, the API route, the CLI and unit tests.
1. **Read-only assistant.** About 6 tools (sales by period, top shops,
   unpaid receipts, production and stock, cash book, price lookup), a chat
   page at `/admin/assistant` built with the shared `Button`, a streaming
   UI and multi-turn conversations.
2. **Observability and evals.** An `AgentRun` table (question, tool calls,
   tokens, latency, stop reason), an eval set of real questions with
   expected numbers, `pnpm eval`, and cost per question.
3. **Write tools with approval.** `draft_receipt` and `record_payment`
   return a proposal. The loop pauses, the UI shows "Approve / Cancel", and
   only an approved call runs, through the same server code the forms use
   (`saveReceipt`, payment rules in `sales-ledger.ts`).
4. **Hardening.** Prompt caching once the tool list is large enough to
   cache, a global rate limit if needed, an optional MCP server that exposes
   the same tools to other clients, and a portfolio write-up.

## Trying it

```bash
# .env.dev: ASSISTANT_PROVIDER="gemini" (+ GEMINI_API_KEY)
#   or  ASSISTANT_PROVIDER="anthropic" (+ ANTHROPIC_API_KEY from the Claude Console)
pnpm assistant "Berapa penjualan Desember 2026? Rasa apa yang paling laku?"
```

Or, while logged in as admin:

```bash
curl -X POST http://localhost:3000/api/admin/assistant \
  -H "Content-Type: application/json" --cookie "<session cookie>" \
  -d '{"question":"Bandingkan penjualan November dan Desember 2026"}'
```

The response includes `steps` (which tools ran, with which arguments),
`stopReason`, `provider`, `model` and token `usage`.
