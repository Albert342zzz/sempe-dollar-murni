# Photo of a handwritten nota → draft nota

Shops still get paper notas. Typing them in again takes time and causes
mistakes. On the phone, the admin now takes a photo of the paper; the AI fills
in the form, the app marks what doesn't add up, and the admin checks and saves.
Nothing is saved without that tap.

**Result (December 2026, made-up notas):** Claude Haiku 5.5 got 78 of 81 whole
notas right (96%) and all 189 product lines, for $0.0007 and 3 seconds per
photo. **No mistake went unmarked.** Real handwriting has not been measured
yet; see [Limits](#limits).

## How it works

```
photo ─► shrink on the phone ─► Claude reads ─► code checks ─► admin compares and saves
         (1568 px, no metadata)  (copies only)   (warnings)      (photo next to the form)
```

1. **The AI only copies.** It returns fixed fields (structured output) and
   `null` for what it can't read. It is told not to calculate or correct: a sum
   it "repaired" would hide the very mistakes the checks look for.
2. **Code checks.** A nota carries its own proof: quantity × price must give the
   amount, the amounts must give the total, and the price list is known. Dates
   must exist and not be in the future. Shops are matched to the shop list, and
   two equally close names count as no match. Neither does a shop of the same
   name with another owner, because each owner has their own debts.
3. **The admin decides.** Warnings stand next to the field they are about and
   disappear when that field is changed.

The AI isn't asked how sure it is. Models are often sure and wrong; arithmetic
isn't.

## What was measured

27 made-up notas, drawn with handwriting fonts and then tilted, blurred,
darkened and shaken: clean, shop shorthand ("kj DK"), messy, tricks (wrong
sums, crossed-out lines, unknown products, a shopping list) and a holdout not
used for tuning. The key metric is the **silent mistake**: wrong, and no
warning. A marked mistake costs a few seconds; a silent one ends up in the
books.

| Model | Whole nota right | Lines right | Silent mistakes | Cost per photo | Typical time |
|---|---|---|---|---|---|
| **Haiku 5.5, medium effort** (used) | 78/81 (96%) | 189/189 | **0/81** | $0.0007 | 3.0 s |
| Haiku 5.5, low effort | 78/81 (96%) | 189/189 | 0/81 | $0.0006 | 1.5 s |
| Sonnet 5.5 | 27/27 (100%) | all | 0/27 | $0.0102 | not compared |

Haiku's three misses are one photo read three times: the word "Bon" (not paid
yet) on a dark picture. The form marks it and asks how it was paid. Sonnet
reads it, at 15 times the price. The two bottom rows were measured just before
the last change to the checks (point 3 below).

### Can the checks really notice a mistake?

"No silent mistakes" could also mean the AI made few mistakes. So mistakes were
put in on purpose (**mutation testing**):

| Wrong on purpose | Noticed |
|---|---|
| Quantity, price or size | 100% |
| Quantity and amount together | 100%, through the total |
| **Flavor** | **0%: all flavors of a size cost the same** |
| Date (another recent day), paid or unpaid | can't be proven from the paper |

This decided the design of the screen. It shows the photo beside the form and
says "compare it with the paper, **the flavors above all**", because that is the
one thing no calculation can catch.

## What the measurements changed

1. **First run: 24 of 27.** The AI had read well; the app understood too little.
   It didn't know "klg" (tin), shortened shop names, or a single price written
   without an amount.
2. **Trying it in the real app found what the evals missed.** One photo opened
   an empty form. Reading that photo 8 more times failed once.
3. **The cause:** the AI copied "5 Wijen 350gr" correctly but left the size
   field empty. Code now looks for the name in the copied line and asks the
   admin to check it. No prompt change was needed.
4. **A photo chosen while the page was still loading was lost.** The button now
   waits until it works.

**Lesson:** one run per case shows whether something *can* work. Only repeats
show how *often* it does.

## Privacy and cost limits

- The photo is sent to Anthropic's API to be read, and it shows a shop's name.
  This is the only AI feature that sends one. It never uses a free AI tier,
  because those may use what they are sent to improve their products.
- The app doesn't store the photo. Its log holds only counts and timing.
- Admins only, 4 MB at most, with limits per hour and per day (lower in the
  public demo).
- `NOTA_PHOTO=off` switches it off; without `ANTHROPIC_API_KEY` the button
  isn't shown.

## Running it

```bash
pnpm eval:nota                               # Haiku, every photo once (about $0.02)
pnpm eval:nota --models haiku,sonnet --trials 3
pnpm eval:nota --only trick                  # one kind, or one nota id
pnpm eval:nota --private                     # real photos, never committed
```

## Limits

- **The photos are drawn, not real.** Fonts are neater than a shop owner in a
  hurry, so expect lower accuracy on real paper. `--private` measures real
  photos kept outside the repository.
- The holdout is small (6 notas) and has been read by now.
- Only the phone form has the button.
- Accuracy in real use is measured by comparing each draft with the nota the
  admin saved ([monitoring](monitoring.md)). Numbers will come after go-live.
