# Monitoring: what the AI does in real use

[Evals](evals.md) say how good the AI is on questions we thought of. Monitoring
says what happens with the ones we didn't: what it costs, how long people wait,
when it fails, and where it is wrong. The page is **Pemantauan AI**
(`/admin/ai`).

## What is recorded

One row per use of an AI feature, in the table `AiCall`:

| Recorded | Why |
|---|---|
| Feature, provider, model | Compare features and models |
| Status and kind of error | "Failed" isn't enough: busy, wrong key and cut-off need different fixes |
| Time, tokens, cost | Cost is stored at that day's price, so a price change doesn't rewrite history |
| 👍 / 👎 | The admin's verdict on an assistant answer |
| Question, answer, tool calls | Admin assistant only: a wrong answer can't be understood without reading it |
| What the admin corrected | Photo reader only, see below |

All features go through one function, `logAiCall` (`src/lib/ai/log.ts`):

- **It never makes anyone wait.** The row is written after the response is sent
  (`after()` in Next.js).
- **It never breaks a feature.** If the write fails, the answer still arrives.
- **Scripts and evals don't count.** Outside a web request nothing is written,
  so test runs can't mix with real use.

## Real accuracy, without an answer key

The photo reader's evals use drawn notas, because nobody has labelled hundreds
of real ones. But the admin checks every draft before saving it. So **the saved
nota is the answer key**: the app compares it with the draft the AI made.

- *Lines unchanged*: how much the AI got right on real handwriting.
- *Changed, though not marked*: the real-world **silent mistakes**. These matter
  most, because the next one may not be caught by a person either.

Only counts and field names are stored ("items changed, 1 of 3 lines"), never
the shop, product or amount.

It is an estimate. An admin may change something that was read correctly, or
save a mistake they didn't see.

## Reading the page

- **Typical time is the median (p50), not the average.** One answer of 40
  seconds would spoil an average. "95% finish within…" (p95) shows what the
  unlucky ones get.
- **Failed answers don't count for speed.** A call that fails at once would make
  the AI look fast.
- **A visitor who closes the chat halfway is not a failure.** It is recorded as
  "stopped", without tokens, because they were not reported yet.
- **An unknown price is shown as unknown, never as free.**
- **"Perlu dilihat"** lists answers rated wrong and failed ones. This closes the
  loop: a real failure becomes a new eval question, and stays fixed.

```
real use ─► log + 👎 ─► read the failures ─► new eval question ─► fix ─► evals pass ─► real use
```

## Privacy

- Text typed by website visitors is never stored, only numbers.
- The assistant's questions and answers are erased after 90 days; the numbers
  stay.
- In demo mode no text is stored at all: the demo login is open, so one visitor
  would read what another typed. The questions shown there are made up.
- The table has row level security on and no public policy, like all others.

## Limits

- Calls that fail are logged with $0, although a failure halfway may have cost
  something. The Claude Console has the real bill.
- Requests refused by our own limits (too many questions) aren't logged.
- There are no alerts; someone has to open the page.
- No real numbers yet: they start when the business goes live.
