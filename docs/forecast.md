# Monthly forecast

Used by Rencana Produksi, Daftar Belanja and the Analitik forecast.
Code: `src/lib/season-forecast.ts`. No AI involved; the AI only words the result.

## Why not a straight line

Most sales come in the weeks before Lebaran, and Lebaran moves about 11 days
earlier every year. A least-squares line through the months can't see that
peak: it is far too low before Lebaran and too high after it.

## Method

1. A *normal month* is the average of the months around it.
2. Each past month gets a ratio: its sales divided by a normal month.
3. The forecast month looks at past months about as far from Lebaran
   (Gaussian weight, 15 days wide; each year older counts 0.85 as much).
4. Forecast = average of the last twelve months x the weighted ratio.

With too little history (fewer than 8 months in the last year, or no month at a
comparable moment) it gives nothing, and the straight line is used as before.

## Backtest

Each month of about 12 years of real history was forecast using only the months
before it. Error is the total miss divided by total sales, in pieces sold.

| Method | All months | Last 3 years | Bias in the 2.5 months before Lebaran |
| --- | --- | --- | --- |
| Straight line (before) | 71% | 82% | -56% |
| Last month | 61% | 67% | -11% |
| Same month last year | 43% | 31% | 0% |
| **Distance from Lebaran** | **31%** | **26%** | **0%** |

Forecasting four months ahead is about as good as one month ahead (30% and 26%).
The remaining error is real: treat the number as a guide, not a target.

The width and the yearly weight were compared on the same history, so the
winner's error is slightly flattering. The nearby settings tried (10 to 20
days) scored 31 to 33%, so the choice hardly matters.
