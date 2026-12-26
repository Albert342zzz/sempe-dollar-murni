# Evals: is the admin assistant right, and which model is enough?

The admin assistant answers questions about sales. A wrong number there can
lead to a wrong decision, so "it looks good" isn't enough. This page describes
how its answers are measured, what the measurements changed, and which model
they justify.

**Result (December 2026):** Claude Haiku 5.5 went from 92% to 100% on the
question set, and from 37% to 100% on questions kept apart from tuning. The
model stayed the same: every gain came from better tool results and
instructions. Sonnet 5.5 costs 18 times more per question and failed on the
same questions as Haiku, so it isn't worth its price here.

## Running it

```bash
pnpm eval                                      # Haiku, every question once
pnpm eval --models haiku,sonnet --trials 3     # compare models, repeat each question
pnpm eval --only trap                          # one category, or one question id
```

It calls paid APIs. `--max-cost` (default $1) stops a run. All answers are
written to `evals/assistant/runs/` (git-ignored), so they can be read and
graded again for free.

## How it works

```
question ──> the real agent loop ──> answer ──> code graders ──┐
                  │                                            ├─> pass / fail
          frozen, made-up data              AI judge (yes/no) ─┘
```

- **Frozen data.** The assistant's tool reads a fixed, made-up data set instead
  of the database, and "today" is always 15 December 2026. The right answers
  never move.
- **Independent answer key.** Expected numbers are added up from the raw rows,
  not with the app's own functions. A bug in the app can't hide in the key.
- **72 questions** in the way an owner types them: lookups, comparisons, slang
  ("bln ini udah ngalahin bln lalu blm?"), follow-ups, missing data,
  out-of-scope questions and traps (false premises, prompt injection).
  Ten of them are a **holdout**, written before the fixes and not used to tune
  them.

| Check | Question it answers | By |
| --- | --- | --- |
| numbers | Does the expected figure appear, rounded or not? | code |
| mentions | Is the right flavor, month or direction named? | code |
| periods | Did the assistant look up the right period? | code |
| grounded | Does every amount and receipt count come from a tool, or from simple arithmetic on it? | code |
| judge | Does the answer follow one written rule, such as "says that 2025 is incomplete"? | Sonnet 5.5 |

Code decides wherever it can: it is free, and gives the same verdict every time.
The judge only handles what numbers can't show. It gets one yes/no rule, never
"is this a good answer?".

## Results

Haiku 5.5, medium effort. Each question was asked two or three times, because
the same question can get a different answer.

| Version | Main set | Holdout | Typical answer | p50 / p95 | Cost per question |
| --- | --- | --- | --- | --- | --- |
| Before | 168/183 (92%) | 11/30 (37%) | 42 words | 2.5 s / 5.4 s | $0.0005 |
| A. Better tool results | 181/183 (99%) | 29/30 (97%) | 38 words | 2.4 s / 5.6 s | $0.0006 |
| B. Unpaid count, short-answer rule, clearer names | 123/124 (99%) | 20/20 | 26 words | 2.2 s / 4.6 s | $0.0006 |
| C. Sales per month in the year summary | 124/124 (100%) | 20/20 | 25 words | 2.2 s / 3.7 s | $0.0005 |

The holdout aims at known weak spots, so its 37% doesn't describe everyday use.
The first two rows were regraded after fixes to the graders (see below).

| Model | Same 59 questions, before the fixes | Holdout, after them | Cost per question |
| --- | --- | --- | --- |
| Haiku 5.5 | 57/59 | 20/20 | $0.0005 |
| Sonnet 5.5 | 57/59 | 10/10 | $0.0101 |

Both models failed on the same two questions, because the tool didn't give them
the data. Low effort on Haiku cost the same as medium. Gemini's free tier
took 45 seconds per question and failed on one of four, so it has no
score here.

**Choice: Haiku 5.5, medium effort.** At $0.0005 a question, 1,000 questions
cost about 50 cents.

## What the evals found

1. **Zero is not "unknown".** Months uploaded as totals have no receipts, and
   the tool returned `receipts: 0`. The assistant told the owner that nothing
   was unpaid. It now gets `null`, with the meaning in the tool's description.
2. **One month looked like a year.** With only December 2025 in the data, the
   assistant gave a 2025 "monthly average" of a twelfth of the truth. The tool
   now names the months it has.
3. **Too little data.** Only the top five flavors were sent, so the slowest
   flavor couldn't be found.
4. **The model picked the wrong maximum.** Asked for the best month, it read 12
   summaries and once chose November instead of March. Code now sorts the
   months. Same principle as everywhere in this app: code computes, the
   model explains.
5. **A fix caused a new error.** After change A the assistant said "1 receipt is
   unpaid". It was 4; the tool only gave the amount. No grader noticed. It was
   found by reading answers, and there is a check for it now.

## Lessons about the graders

- **The first score was 98%, and too good.** The questions were too easy.
  Harder ones brought it down to 92% and showed the problems above.
- **Graders have bugs too.** One accepted 10 million for 9 million. Another
  rejected correct arithmetic done in two steps. They have their own tests.
- **A lenient grader is worthless.** Fed with random amounts, the "grounded"
  check let 19% through when six months were involved. It is 5% now.
- **When different models fail on the same question, suspect the tool or the
  grader** before the model.

## Limits

- The set is saturated: 100% means "no known failures", not "never wrong". New
  failures seen in real use should become new questions.
- The holdout has been read by now. The next round of tuning needs a fresh one.
- The judge's verdicts were spot-checked by hand, not measured against a
  labelled set.
- The data is made up. Real use will bring questions nobody thought of; that is
  what the [monitoring page](monitoring.md) is for.
