# Go-live checklist: 2027 books

Moving everything that is on `demo` to production (`main`) before the 2027
books start on 1 January 2027. Do the steps in order; each one has a way to
check it worked.

## 1. Release branch (code)

- [ ] Branch `release/2027` from `demo`
- [ ] `vercel.json` on the release branch says `"regions": ["sin1"]` (Singapore,
      next to the production database; the demo's is in Tokyo, `hnd1`) and has
      no `crons`: the nightly demo reset has no place there (it also refuses
      to run without the demo marker). This file is the only difference in
      code: future dates follow `DEMO_MODE`
- [ ] Version: on `demo`, `1.0.0-rc.1` becomes `1.0.0` in `package.json`, and
      `CHANGELOG.md` gets the go-live date; then merge `demo` into the release
      branch ([releases.md](./releases.md)). Until then the check "Version is
      ready" on the pull request fails on purpose
- [ ] Checks pass: `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build`
- [ ] Code review of `main...release/2027`
- [ ] Pull request `release/2027` → `main` (don't merge yet)

## 2. Back up the production database

Several pending migrations change the sales tables, which already hold the
2026 data in production. Back up first, so a failed migration can be undone.

- [ ] Supabase dashboard (production project) → Database → Backups: confirm a
      recent backup exists, or take a manual one
- [ ] After go-live: **Akun → Unduh cadangan** (or Keuangan → Google Sheets)
      saves every table as one file; do it monthly. Prove it can be restored
      with `pnpm backup:restore --file … --check` (see `scripts/restore-backup.mts`)
- [ ] Note the time of the backup here: ____________

## 3. Migrate the production database

```bash
node scripts/with-env.mjs .env.prod "pnpm exec prisma migrate status"   # lists what's pending
pnpm db:deploy:prod                                                      # applies it
node scripts/with-env.mjs .env.prod "pnpm exec prisma migrate status"   # must say "up to date"
```

Pending since the last release (20):
`sales_receipts`, `sales_spreadsheet`, `receipt_note_debt`, `sales_ledger`,
`production_batches`, `cash_book`, `finance_2027`, `size_net_weight`,
`price_tiers`, `book_spreadsheets`, `archive_months`, `reminder_skips`,
`archive_months_rls`, `reminder_skips_rls`, `season_plan`, `archive_costs`,
`ai_call`, `production_output`, `packaging_stock`, `price_log`.

Rehearsed on 26 December 2026 on a throwaway local Postgres: the schema of
`main` with 4,800 made-up sales rows, then the first 16 migrations. They took a few
seconds, changed no existing row, and the result matches `schema.prisma`. The
opening import, the archive import and the cost history import ran on it too.
The last two came later and have run on the demo database. They only add:
`ai_call` one empty table, `production_output` two empty tables, two empty
columns on `ProductMovement` and two values to its type.

- [ ] If a migration fails: stop, don't merge the code; restore the backup or fix
      and re-run

## 4. Production environment variables (Vercel → production project)

| Variable | Needed | Notes |
| --- | --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | ✅ | production Supabase |
| `AUTH_SECRET` | ✅ | keep the existing value (changing it logs everyone out) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Google login |
| `NEXT_PUBLIC_SITE_URL` | ✅ | the real address. `sempedollarmurni.com` (the fallback in code, and the contact email's domain) wasn't registered on 26 December 2026: register it, or use the `vercel.app` address here and another email in `src/lib/contact.ts` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` | ✅ | Google Sheets books |
| `GEMINI_API_KEY` | optional | only if `AI_PROVIDER` is not set |
| `ANTHROPIC_API_KEY` | for AI | production key (Sensitive), with a spend limit in the Claude Console |
| `AI_PROVIDER=anthropic` | for AI | chat, recommender, narratives on Claude Haiku |
| `ASSISTANT_PROVIDER=anthropic` | for AI | admin assistant; leave unset to hide it |
| `DEMO_MODE`, `CRON_SECRET` | ❌ | demo only, never in production (`DEMO_MODE` would also allow future dates) |

- [ ] Variables set, then merge the pull request → Vercel deploys `main`
- [ ] GitHub shows the release `v1.0.0`, and the Akun page says "Versi 1.0.0"
- [ ] The site opens, admin login works, no errors in Vercel → Logs
- [ ] `curl -sI https://<domain>/admin | grep -i x-vercel-id` names `sin1`
      (Singapore, next to the production database)

## 5. Opening data for 1 January 2027

Entered in the admin (production) by the business, dated **1 January 2027**.
**Keuangan → Persiapan Buku** (`/admin/setup`) shows the list below with what
is already filled in and links to each page; the reminder bell also shows it
in December and January until the required steps are done.

- [ ] **Kas:** one opening balance, all the money on 1 January (drawer, bank, e-wallet)
- [ ] **Bahan Baku:** stock count (opname) of every material
- [ ] **Stok Barang Jadi:** stock count of every product
- [ ] **Piutang:** opening balance per shop for money still owed from 2026
      (Piutang → Saldo awal 2027)
- [ ] **Daftar Toko:** shops, contacts, price groups
- [ ] **Harga Jual:** general prices, price groups, special prices
- [ ] **Absensi:** employees, with days worked before 2027 (for THR)
- [ ] **Google Sheets:** 2027 files created, shared with the service account,
      linked on Keuangan → Google Sheets
- [ ] **Archive:** import of the old workbooks' monthly history
      (`pnpm archive:import … --write` with `.env.prod`, see `scripts/import-archive.mts`)
- [ ] **Cost history:** HPP and material prices of the old years, for the yearly
      HPP chart (`pnpm costs:import --file private/cost-history.json --write`
      with `.env.prod`, see `scripts/import-costs.mts`)

Most of this can be imported from one JSON file instead of typed (format:
`docs/examples/opening.json`; the real file stays in the git-ignored
`/private`). It is safe to run again, and keeps values already in the web:

```bash
pnpm opening:import --file private/opening-2027.json --check                                   # checks the file only
node scripts/with-env.mjs .env.prod "pnpm opening:import --file private/opening-2027.json"     # rehearsal, saves nothing
node scripts/with-env.mjs .env.prod "pnpm opening:import --file private/opening-2027.json --write"
```

Without the stock counts and opening balances, January's profit and the cash
balances are wrong, so these come before the first real entry.

## 6. Smoke test (production, first day)

- [ ] Record one receipt on a phone; send its invoice to WhatsApp
- [ ] Record a debt payment; check Piutang
- [ ] One Buku Kas entry; check Kas
- [ ] One production with its packages and leftover; check Stok Barang Jadi
- [ ] Attendance for today; the red dot on Absensi goes away
- [ ] Google Sheets updates after an entry
- [ ] (If AI is on) ask the assistant one question; check the Claude Console usage

## Rollback

- **Code:** Vercel → Deployments → previous deployment → Promote (instant).
- **Database:** restore the backup from step 2 (loses entries made after it).
