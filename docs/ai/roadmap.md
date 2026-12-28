# AI Engineering Roadmap

This project has two goals:

1. **Digitalize a real business.** Sempe Dollar Murni is an Indonesian MSME
   (*UMKM*, a micro, small and medium enterprise) that makes and sells
   cookies. The web app replaces years of hand-kept spreadsheets. Its daily
   users are not technical, so the core flows (receipts, cash book,
   attendance) must stay simple. AI features may help them, never get in
   their way.
2. **Learn AI engineering in public.** Every AI feature is built the way
   production teams build them: designed first, measured with evals,
   observed in production, and written up with its trade-offs.

The second goal never outranks the first. A feature that makes the daily
work harder doesn't ship, however interesting it is technically.

## What "AI engineer" means here

An AI engineer builds reliable products on top of large language models
(LLMs). They don't train the models. They decide where a model helps, how
to give it the right context and tools, and how to prove that the result
works.

| Competency | The question it answers | Status |
| --- | --- | --- |
| LLM fundamentals | What are tokens, context windows and hallucinations, and why do models fail? | ✅ in use |
| Prompt and context engineering | How do instructions and context make answers consistent? | ✅ in use |
| Tool use and agents | When is one model call enough, and when is an agent needed? | ✅ [admin assistant](admin-assistant.md) |
| Provider independence | How does the app switch models without code changes? | ✅ Claude / Gemini adapters |
| Guardrails | How are model outputs validated, and how are cost and loops capped? | ✅ zod validation, step and daily caps |
| Cost and latency | Which model is the cheapest one that is good enough? | ✅ [measured](evals.md): Haiku 5.5 |
| **Evaluation** | How do we prove the system is right, with numbers? | ✅ [72-question eval set](evals.md) |
| **Observability** | What happens in production: cost, latency, failures, feedback? | 🟡 built, waiting for real use |
| Retrieval (RAG) | When does retrieval help, and when is it the wrong tool? | ⬜ Phase 5 |
| Security | Prompt injection, data leaks, unsafe actions | 🟡 read-only so far, Phase 4 |
| Product sense | Does this need AI at all? | ✅ "code computes, the model explains" |

## Phases

Order matters: **evals come before new features**, so every later change can
be measured instead of judged by feel.

### Phase 0: Go-live (until 1 January 2027)
Ship the web app to production so the business uses it daily.
- [ ] Merge `demo` → `main`
- [ ] Production migrations, environment variables, opening balances
- [ ] First week of real use

*Learn:* deployment, secrets management, database migrations.
*Portfolio proof:* "used daily by a real business".

### Phase 1: Evaluation ⭐
- [x] Eval set: 72 questions with expected answers from frozen, made-up data ([evals.md](evals.md))
- [x] `pnpm eval`: runs the set, grades the answers, and reports accuracy, cost and latency
- [x] Compare models: Claude Haiku vs Claude Sonnet (Gemini's free tier was too slow and unreliable to score)
- [x] Add prompt-injection and out-of-scope questions (the model must refuse to invent numbers)

*Terms:* eval set, golden dataset, ground truth, grader, exact match vs
LLM-as-judge, regression test.
*Portfolio proof:* a table of accuracy, cost per question and latency per
model, and the model choice it justifies.

### Phase 1b: Photo of a handwritten nota ⭐
- [x] Photo → draft nota on the phone: the AI copies, code checks, the admin saves ([nota-photo.md](nota-photo.md))
- [x] `pnpm eval:nota`: 27 made-up notas, with silent mistakes as the key metric
- [x] Mutation tests: which mistakes can the checks notice, and which can't they?
- [ ] Measure on real photos (kept outside the repository)

*Terms:* vision, structured output, silent failure, mutation testing,
human-in-the-loop.
*Portfolio proof:* "189/189 lines right, 0 silent mistakes, $0.0007 per photo".

### Phase 2: Observability
- [x] `AiCall` log for every AI feature: tokens, cost, latency, status ([monitoring.md](monitoring.md))
- [x] Monitoring page in the admin; 👍 / 👎 on answers
- [x] Cost per 7, 30 or 90 days and the most common questions
- [x] Photo reader: each draft compared with what the admin saved
- [ ] First month of real numbers; real failures become eval questions

*Terms:* tracing, telemetry, token usage, p50 / p95 latency, cost per task,
feedback loop.
*Portfolio proof:* real production numbers (questions per week, cost per month).

### Phase 3: More tools and better context
- [ ] Five more read-only tools: receivables, stock, profit and loss, cash book, shop lookup
- [ ] Streaming answers in the chat UI
- [ ] Prompt caching where the prompt is long enough to benefit

*Terms:* tool schema, context engineering, prompt caching, structured
output, streaming.
*Portfolio proof:* "agent with six tools, X% accuracy on the eval set".

### Phase 4: Actions with human approval
- [ ] `record_payment` and `draft_receipt` return a proposal; nothing is written until the admin taps "Approve"
- [ ] Every approved action is logged and safe to retry

*Terms:* human-in-the-loop, guardrails, prompt injection, least privilege,
idempotency, audit log.
*Portfolio proof:* the approval flow diagram and its tests.

### Phase 5: Retrieval where it fits
- [ ] App help guide: answers come from written guide pages, with sources
- [ ] Meaning-based search in free-text cash book notes ("transport" also finds "fuel")
- [ ] Measure retrieval separately from the answers

*Terms:* embeddings, chunking, vector search (pgvector), hybrid search,
reranking, recall@k.
*Portfolio proof:* a write-up of when retrieval is the right tool and when
tool calls are (numbers always come from tools).

### Phase 6: AI for data import
- [ ] Old spreadsheets: the model proposes a column mapping (structured
  output), code applies it to every row, and an admin confirms
- [ ] Measure mapping accuracy on files with known answers

*Terms:* structured extraction, schema mapping, confidence score, batch API.
*Portfolio proof:* "spreadsheets with shifting layouts imported at X% accuracy".

### Phase 7: MCP server
- [ ] Expose the same read-only tools over the Model Context Protocol, local first (stdio)

*Terms:* MCP, transport, OAuth.
*Portfolio proof:* a short video of the tools used from Claude Desktop.

### Phase 8 (optional): When not to fine-tune
- [ ] Classify cash book entries into categories three ways: plain prompt, few-shot prompt, small fine-tuned model (Python)
- [ ] Compare accuracy, cost and effort

*Terms:* few-shot, fine-tuning, baseline, ablation.
*Portfolio proof:* a write-up with the numbers, whichever approach wins.

### Phase 9 (idea): Shop follow-up agent on WhatsApp
Ask a shop how much it has left when it is probably running low or hasn't
ordered for longer than usual, and turn its answer into an order.
- [ ] Step A, no AI: list the shops to contact, from each shop's own ordering
  rhythm; the owner sends a prepared message by hand
- [ ] Step B: the official WhatsApp Business Platform sends the message after
  the owner approves; the model reads the reply into structured data (what is
  left, flavors, sizes, quantities, wanted date), saved per shop
- [ ] An order in a reply becomes a **draft** order and a notification; the
  owner confirms it before the shop gets a "yes". These orders go into the
  admin's "Pesanan" menu, which is on hold until then: ordering on the website
  was switched off in December 2026 (`src/lib/features.ts`)
- [ ] Step C: automatic sending within limits (only shops that agreed, daytime,
  a maximum per shop per month, a way to stop, handover to a person)
- [ ] Eval set of made-up replies: slang, typos, several flavors in one
  message, "still plenty", questions about price, attempts to get a discount

Never: unofficial WhatsApp libraries (the number can be banned), or a promise
about price, discount, stock or delivery date by the model.

*Terms:* event-driven agent, webhook, structured extraction, conversation
state, handover, opt-in, idempotency.
*Portfolio proof:* "X% of replies read correctly, 0 wrong orders confirmed,
Y orders per month started by the agent".

## How each feature is built

1. **Design first.** Write the problem, the options, the choice and how it
   will be measured (a short design doc; record big decisions).
2. **Baseline, change, measure.** "It feels better" doesn't count; the eval
   set decides.
3. **Write down the trade-off.** For example: "Haiku: 92% at $0.001 per
   question; Sonnet: 97% at 20× the cost. Haiku is enough for this job."
4. **English for repo docs and commits**, so anyone can read them.
5. **Real data stays private.** The public demo runs on generated data only.

## Learning resources

- Anthropic documentation (docs.claude.com): tool use, prompt engineering,
  evaluation; and Anthropic's article "Building effective agents".
- *AI Engineering* by Chip Huyen (O'Reilly).
- Hamel Husain on evals ("Your AI product needs evals") and Eugene Yan,
  "Patterns for building LLM-based systems".
- DeepLearning.AI short courses on tool use, RAG and evaluation.

Rhythm per phase: read one relevant resource → build it here → write one
paragraph on what was learned. Those paragraphs become the case study.

## The finished portfolio

- This repository, with an English case study in the README: the problem,
  the architecture, eval results, real monthly cost, and the trade-offs.
- The public demo, which anyone can try (generated data).
- A 2–3 minute video: a receipt recorded on a phone, the assistant answering
  a question, the eval dashboard.
- One or two articles on what was measured and learned building AI for a
  small business.
