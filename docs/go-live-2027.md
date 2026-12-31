# Go-live checklist: 2027 books

Putting what is on `demo` into production. The demo stays where it is.

| | Demo | Production |
| --- | --- | --- |
| Branch | `demo` | `main` |
| Runs on | Vercel | Hostinger, Node.js web app |
| Database | Supabase (PostgreSQL), made-up data | Hostinger (MariaDB), **starts empty** |
| Sign-in | Google through Supabase | straight with Google |

Nothing is copied from the demo's database. Production is filled with the real
data from scratch, including the workbooks of earlier years. The books start on
1 January 2027; go-live can be later (step 7).

Do the steps in order; each one has a way to check it worked. What it says about
Hostinger comes from their help pages of December 2026; the names of buttons
may differ a little.

## 1. The hosting

What the app needs, and what the plans offer:

| | Needed | Web Single | Web Premium |
| --- | --- | --- | --- |
| Next.js app from GitHub | 1 | 1 website | 3 websites |
| Memory | about 200–350 MB | 1 GB | 2 GB |
| Database | small, the gallery photos are most of it | 3 GB, 2 databases | 3 GB, 10 databases |
| Database connections | 5 | 25 | 50 |
| SSH | not needed | no | yes |

- [ ] Server location **Indonesia** (Asia). App and database are then on the same
      server, close to the users
- [ ] Look up in hPanel whether backups are weekly or daily; they include the
      database, and it can be restored on its own
- [ ] The domain: register it or connect it. Until then Hostinger gives a
      temporary address, which is fine for trying out

Good to know: Hostinger stops the app when nobody has used it for a while and
starts it at the next visit. That first page takes a few seconds longer
(3 seconds from stopped to home page on a laptop, 0.3 after that). If it bothers
people, a cron job (hPanel → Cron Jobs → Custom) that opens the login page every
few minutes may keep it awake; Hostinger doesn't promise that.

## 2. Google sign-in

Google Cloud Console, the same project as the Google Sheets service account:

- [ ] OAuth consent screen: External, app name, support email; then **publish**
      it. The app only asks for name and email address
- [ ] Credentials → Create credentials → OAuth client ID → Web application, with
      the redirect address `https://<domain>/auth/google/callback`. For the
      temporary address add a second one
- [ ] Keep the client ID and secret for step 4; never in the repo or a chat

## 3. The database

- [ ] hPanel → Databases: create a database and a user with a long random
      password. The address for the app is
      `mysql://USER:PASSWORD@127.0.0.1:3306/DATABASE` (`127.0.0.1`, not
      `localhost`). Characters like `@ : / #` in the password must be written
      as `%40 %3A %2F %23`
- [ ] phpMyAdmin shows the MariaDB version: 12.3 is tested; with another one run
      `pnpm test:db` against that version first ([databases.md](./databases.md))

The tables are made by the first build (step 4).

## 4. The app

hPanel → Websites → Add website → Web app → import from GitHub.

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Node.js | 22 or newer |
| Package manager | pnpm (found by its lockfile) |
| Build command | `pnpm run build` (on MariaDB it makes or updates the tables, then builds) |

Environment variables. Hostinger may fill in names from `.env.example`: remove
the ones not in this table, the Supabase ones above all, because
`NEXT_PUBLIC_SUPABASE_URL` switches the sign-in back to Supabase.

| Variable | Needed | Notes |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | step 3 |
| `AUTH_SECRET` | ✅ | a new long random string, not the demo's |
| `NEXT_PUBLIC_SITE_URL` | ✅ | `https://<domain>`, exactly what people open; the sign-in uses it. Changing it needs a new build |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | ✅ | step 2 |
| `FIRST_ADMIN_EMAIL` | ✅ | the first admin; does nothing once there is an admin |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` | ✅ | Google Sheets books |
| `ANTHROPIC_API_KEY` | for AI | a production key, with a spend limit in the Claude Console |
| `AI_PROVIDER=anthropic` | for AI | chat, recommender, narratives |
| `ASSISTANT_PROVIDER=anthropic` | for AI | admin assistant; leave out to hide it |
| `DEMO_MODE`, `CRON_SECRET`, `DIRECT_URL`, `NEXT_PUBLIC_SUPABASE_*` | ❌ | demo only |

Before the merge:

- [ ] On `demo`: `1.0.0-rc.1` becomes `1.0.0` in `package.json`, and
      `CHANGELOG.md` gets the date; then merge `demo` into `release/2027`
      ([releases.md](./releases.md)). Until then "Version is ready" fails on purpose
- [ ] The old Vercel project of production no longer deploys `main`: disconnect
      it from GitHub, but don't delete it
- [ ] Merge the pull request `release/2027` → `main`, and create the web app

Check:

- [ ] The build log shows the migration and ends well. If it says
      `prisma: not found`, the development packages weren't installed: remove a
      `NODE_ENV` variable if there is one
- [ ] The site opens with https; GitHub shows the release `v1.0.0`
- [ ] Sign in with the address of `FIRST_ADMIN_EMAIL`; Akun says "Versi 1.0.0"
- [ ] Another Google account is refused
- [ ] Admin → Pengguna: invite the other admins

## 5. Scripts from the laptop

The catalogue and the old workbooks are imported from the laptop, over an
encrypted connection to the database.

- [ ] hPanel → Databases → External connections: allow **only the laptop's own
      IP address**, never "Any IP address"
- [ ] `.env.prod` on the laptop: replace what is in it by one line,
      `DATABASE_URL="mysql://USER:PASSWORD@<hostname shown there>:3306/DATABASE?ssl=true"`
- [ ] `node scripts/with-env.mjs .env.prod "pnpm db:generate"`: the scripts now
      talk to MariaDB. A refused certificate means the connection isn't safe:
      stop there, don't leave `ssl=true` out
- [ ] `node scripts/with-env.mjs .env.prod "pnpm db:seed"`: flavors, sizes,
      starting prices and the gallery photos
- [ ] After step 6: remove the IP address again, and run `pnpm db:generate` to
      go back to the demo's database

## 6. Opening data for 1 January 2027

Entered in the admin (production) by the business, dated **1 January 2027**,
also when go-live is later.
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
- [ ] **2026:** each month's sales workbook uploaded on Laporan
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

## 7. Catch up

Between 1 January and go-live the business writes on paper or in Google Sheets.

- [ ] Enter those days with their real dates: receipts, debt payments, cash
      book, materials bought, production, attendance
- [ ] Count the finished goods and materials once more and compare with the web
- [ ] Compare Kas with the money that is really there

## 8. Smoke test (production, first day)

- [ ] Record one receipt on a phone; send its invoice to WhatsApp
- [ ] Record a debt payment; check Piutang
- [ ] One Buku Kas entry; check Kas
- [ ] One production with its packages and leftover; check Stok Barang Jadi
- [ ] Attendance for today; the red dot on Absensi goes away
- [ ] Google Sheets updates after an entry
- [ ] (If AI is on) ask the assistant one question; check the Claude Console usage

## 9. Backups

- [ ] Akun → Unduh cadangan: all tables in one file. Do it before every release
      and every month, and keep the files off the hosting
- [ ] Prove once that one can be put back:
      `pnpm backup:restore --file … --check` (`scripts/restore-backup.mts`)

## Rollback

- **Code:** hPanel → the website → Deployments → an earlier one → roll back (it
  keeps the last two).
- **Database:** hPanel → Backups → restore the database, or put back the file of
  step 9. Both lose what was entered after it.
