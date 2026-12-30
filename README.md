# Sempe Dollar Murni — AI‑Integrated Company Profile & E‑Commerce

[![Live Demo](https://img.shields.io/badge/Live_Demo-Try_It-b8623d?style=for-the-badge&logo=vercel&logoColor=white)](https://sempe-dollar-murni-demo.vercel.app/)
[![CI](https://github.com/Albert342zzz/sempe-dollar-murni/actions/workflows/ci.yml/badge.svg)](https://github.com/Albert342zzz/sempe-dollar-murni/actions/workflows/ci.yml)

A full‑stack web app for **Sempe Dollar Murni**, a real Indonesian UMKM (small business) making traditional crunchy *Sempe* snacks in Temanggung since 1986. It combines a public storefront, a full admin panel (receipts, cash book, stock, recipe costs, attendance), and **AI features whose answers are measured, not assumed**.

> **🔗 Live demo:** **<https://sempe-dollar-murni-demo.vercel.app/>** (made‑up data; on the [login page](https://sempe-dollar-murni-demo.vercel.app/login), choose **"Masuk sebagai Admin Demo"** to open the admin panel)
> **Stack:** Next.js 16 · React 19 · TypeScript · Tailwind v4 · Prisma 7 · Supabase · Claude · Google Gemini

<p align="center">
  <img src="./docs/images/home.png" width="270" alt="Admin home on a phone: cash balance, today's sales and large menu icons" />
  &nbsp;&nbsp;
  <img src="./docs/images/assistant.png" width="270" alt="The admin assistant names March as the best month of 2026, then says October's unpaid amount was not recorded, so it is unknown and not zero" />
  &nbsp;&nbsp;
  <img src="./docs/images/nota-photo.png" width="270" alt="A photo of a handwritten receipt above the form the AI filled in; a yellow note says 7 × 22,000 is 154,000, not the 145,000 written on the paper" />
</p>
<p align="center"><sub>The admin panel on a phone; the AI assistant saying "unknown, not zero" when the data isn't there; and a paper receipt read from a photo, with the paper's own calculation mistake marked.</sub></p>

---

## 📊 Measured AI: 92% → 100% on the same model

The admin assistant is an agent that answers questions about sales ("which month was best?") by calling typed tools. A wrong number could lead to a wrong business decision, so its answers are tested with an **eval set of 72 questions** on frozen, made‑up data.

| Claude Haiku 5.5 | Before | After |
|---|---|---|
| Main questions answered correctly | 168/183 (92%) | **124/124 (100%)** |
| Holdout questions (aimed at weak spots, not used for tuning) | 11/30 (37%) | **20/20 (100%)** |
| Slow answers (p95) | 5.4 s | **3.7 s** |
| Typical answer length | 42 words | **25 words** |
| Cost per question | $0.0005 | $0.0005 |

<sub>Each question was asked two or three times. 100% means "no known failures", not "never wrong".</sub>

- **The tool was the problem, not the model.** Before the fixes, Sonnet 5.5 failed on the same two questions as Haiku 5.5 at 18× the cost. Better tool results fixed them, so the cheapest model stayed.
- **Graded by code first.** Every amount in an answer must come from a tool, or from simple arithmetic on it. An AI judge only decides yes/no rules that numbers can't show.
- **The graders are tested too.** One of them accepted 19% of random amounts until it was tightened to 5%.
- **A fix caused a new error,** found by reading answers by hand. It is now a permanent check.

> 📖 [**Method, results and limits**](./docs/ai/evals.md) · [Assistant design](./docs/ai/admin-assistant.md) · [AI roadmap](./docs/ai/roadmap.md) · Run it: `pnpm eval`

### 📷 Handwritten receipt → draft, with no silent mistakes

The admin photographs a paper receipt, Claude copies what is written, code checks the arithmetic, and the admin compares and saves.

| Claude Haiku 5.5, 27 made‑up receipts × 3 | |
|---|---|
| Product lines right | **189/189** |
| Whole receipts right | **78/81 (96%)** |
| Mistakes without a warning | **0** |
| Per photo | $0.0007, 3 seconds |

- **The AI copies, code judges.** Quantity × price must match the amount and the total, so the model is never asked how sure it is.
- **The checks were attacked on purpose.** Wrong quantities, prices and sizes are always noticed; a wrong flavor never is, because all flavors cost the same. So the screen asks the admin to compare the flavors.
- **Honest limit:** the photos are drawn with handwriting fonts. Accuracy on real handwriting is still to be measured.

> 📖 [**Method, results and limits**](./docs/ai/nota-photo.md) · Run it: `pnpm eval:nota`

### 📈 Monitored in real use

<img src="./docs/images/ai-monitoring.png" width="270" align="right" alt="The AI monitoring page on a phone: cost over 30 days, number of calls, failures, answer time, and a chart of calls per day" />

Evals cover the questions we thought of; monitoring shows the rest. Every AI call is logged with its cost, time, tokens and outcome.

- **The saved receipt is the answer key.** The app compares the AI's draft with what the admin saved, which measures accuracy on real handwriting without labelling anything.
- **Silent mistakes are counted in real use too:** corrected by the admin, though nothing asked to check it.
- **👎 and failures** are listed with the question, the answer and the tools used, ready to become new eval questions.
- **Private by design:** visitors' chat text is never stored, and the admin's questions are erased after 90 days.

> 📖 [**What is logged, and how to read it**](./docs/ai/monitoring.md) · <sub>The picture shows the demo's made-up numbers.</sub>

<br clear="right" />

---

## ✨ Highlights

### Storefront (public)
- Product catalog with **per‑flavor × per‑size pricing** (10 flavors, 8 sizes)
- Interactive flavor showcase (each flavor themed by its own accent color)
- Ordering via WhatsApp, with the chosen flavor and size already in the message. A multi‑flavor cart, customer accounts and order history are built too, but **switched off** (`src/lib/features.ts`): the business only takes orders it can handle by hand for now
- Gallery with an admin‑managed image manager
- Google OAuth login, responsive design, skeleton loading states, a11y (keyboard focus, skip‑link), SEO + dynamic OpenGraph image

### Admin panel
- **Dashboard** — KPIs, monthly sales, top flavors, a colorblind‑safe **pie chart** (palette validated, not eyeballed)
- **Products** — flavor × size price matrix editor
- **Orders** (switched off together with the cart) — status workflow (Baru → Diproses → Selesai → Dibatalkan)
- **Reports** — upload the owner's messy monthly **Excel** → parsed, analyzed, visualized
- **Analytics** — cross‑report trends, anomaly detection & forecasting
- **Gallery** — drag‑and‑drop reorder, upload with real progress bar, images auto‑resized
- **Users** — role management (USER / ADMIN)
- Web‑traffic **Insight** (WhatsApp‑click / product‑view tracking)

### 🧠 AI features (Claude or Gemini, chosen by configuration)
1. **Admin assistant** — an agent with a hand‑written tool loop, zod‑validated arguments, step and daily caps, and one adapter per AI provider. [Measured with evals](./docs/ai/evals.md).
2. **Photo → receipt** — Claude vision with structured output reads a handwritten receipt into a draft; arithmetic checks mark what doesn't fit, and a person saves it. [Measured too](./docs/ai/nota-photo.md).
3. **"Mbak Sempe" chat assistant** — streaming customer‑service chat; the system prompt is built live from the DB (flavors + current prices), so answers are always accurate.
4. **Sales‑report insight** — upload an Excel of a month's sales → deterministic parser extracts the numbers → the model narrates a summary.
5. **Cross‑report analytics** — statistics across all months (growth, z‑score anomalies, linear‑regression forecast) → the model turns the findings into a readable analysis.

---

## 🧩 The key engineering principle: **hybrid AI — code computes, AI narrates**

Totals, trends and forecasts are calculated by deterministic code; the LLM *interprets and phrases* pre‑computed, **anonymized aggregates**. The assistant may compare two of those numbers, and the evals check that arithmetic. This keeps results accurate and reproducible, protects privacy (these features send no customer names or single transactions; only the receipt photo does, [as described here](./docs/ai/nota-photo.md#privacy-and-cost-limits)), and keeps prompts small and cheap. The written insights also have a **template fallback** (toggle `USE_AI_INSIGHT=false`).

```
Excel upload ─► SheetJS parse ─► deterministic math (totals, anomalies, forecast)
                                        │  (aggregates only — no PII)
                                        ▼
                             Claude / Gemini ─►  natural‑language narrative
```

> 📖 **Deep dive:** [**How the AI works**](./docs/AI.md) — a plain‑English, no‑ML‑background walkthrough of each AI feature.

---

## 🏗️ Architecture

```
                 ┌────────────────────────── Next.js 16 (App Router) ──────────────────────────┐
  Browser ─────► │  Public routes  ·  Admin routes  ·  Route Handlers  ·  Server Actions        │
                 │        │                 │                  │                 │               │
                 │        ▼                 ▼                  ▼                 ▼               │
                 │   React 19 UI      proxy.ts (JWT       /api/chat        Prisma 7            │
                 │   Tailwind v4      admin guard)        (AI stream)      (driver adapter)    │
                 └────────────────────────────────────────────┬───────────────────┬────────────┘
                                                              │                   │
                                    Supabase Auth (Google) ◄──┘                   ▼
                                    Claude / Gemini API                  Supabase PostgreSQL
```

- **Dual auth:** Supabase session (customers) + a separate signed **JWT cookie** (jose) that gates `/admin/*` via `proxy.ts` middleware, issued only when the DB role is `ADMIN`. The admin session lasts 30 days and re‑checks the role in the database every hour; customer sessions are logged out after an hour.
- **Images in the DB:** gallery photos are stored as `Bytes`, resized to WebP with **sharp** on upload, and served through a cached route (`/api/gallery/[id]?v=updatedAt`).

---

## 🛠️ Tech stack

| Area | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Server Actions, Turbopack) · React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| Database | Supabase PostgreSQL + Prisma 7 (`@prisma/adapter-pg`); also runs on MySQL / MariaDB ([how](./docs/databases.md)) |
| Auth | Google sign-in through Supabase Auth, or straight with Google (OpenID Connect, PKCE) where there is no Supabase; `jose` JWT for admin |
| AI | Claude via `@anthropic-ai/sdk` and Google Gemini via `@google/genai` (agent with tools, streaming chat, narration) |
| Charts | Recharts (validated colorblind‑safe palette) |
| Excel | SheetJS (`xlsx`) |
| Images | `sharp` (resize → WebP) |

---

## 🚀 Getting started

**Prerequisites:** Node 20+, `pnpm`, a Supabase project, and an API key for Google AI Studio (free) or Claude.

```bash
# 1. Install
pnpm install

# 2. Configure — copy the example and fill in real values (local file: .env.dev)
cp .env.example .env.dev

# 3. Database — apply migrations & seed flavors/sizes/prices/gallery
pnpm prisma migrate deploy
pnpm prisma db seed

# 4. Run
pnpm dev            # http://localhost:3000
```

### Environment variables
See [`.env.example`](./.env.example) — `DATABASE_URL` / `DIRECT_URL` (Supabase), `AUTH_SECRET`, `NEXT_PUBLIC_SUPABASE_URL` / `_ANON_KEY` (or `GOOGLE_CLIENT_ID` / `_SECRET` to sign in without Supabase), `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`, and `NEXT_PUBLIC_SITE_URL`.

### First admin
While online ordering is off, only admins can sign in. Without Supabase, set `FIRST_ADMIN_EMAIL` and sign in with that Google account; it works while there is no admin yet. With Supabase, add the first one by hand via Prisma Studio (`pnpm prisma studio`) or SQL: a `UserInvite` row with your email in lowercase and the role `ADMIN`, then sign in with Google. Afterwards roles are managed in **Admin → Pengguna**, where you can also **add a user by email before they have ever signed up** — the invite is consumed on their first Google login and the role applied automatically.

---

## ✅ Testing & CI

The deterministic core — the Excel **sales parser** and the **cross‑report analytics** (growth, z‑score anomalies, linear‑regression forecast) — is covered by **[Vitest](https://vitest.dev) unit tests**. These are exactly the parts where correctness matters most, and they run **fully offline** (the parser builds an in‑memory workbook; the analytics import to Prisma is stubbed), so no database or API key is needed.

```bash
pnpm test          # run once
pnpm test:watch    # watch mode
pnpm test:db <server> <server>   # the same saves and calculations on real databases, compared
pnpm eval          # AI evals; calls a paid API, so never part of CI
```

Every push and PR to `main` and `demo` runs **lint → unit tests → production build** via [GitHub Actions](./.github/workflows/ci.yml), and next to it the **database tests**: every save action and calculation on PostgreSQL, MySQL and MariaDB, whose results must be equal ([details](./docs/databases.md)). The build doubles as the type check (it resolves the Next.js generated types and native modules that a standalone `tsc` does not).

---

## ☁️ Deploy

The demo runs on Vercel, production on ordinary Node.js hosting with MariaDB ([go-live guide](./docs/go-live-2027.md)). On Vercel:

1. Push to GitHub and import the repo in Vercel.
2. Add all env vars from `.env.example` (set `NEXT_PUBLIC_SITE_URL` to the Vercel URL).
3. Deploy. Migrations run against Supabase; `sharp` and the AI/Prisma routes run on the Node runtime.

### Demo environment

The same repo runs a second deployment for showcasing the admin panel with **fake data**:

| | Production | Demo |
|---|---|---|
| Deployed from | branch `main` | branch `demo` |
| Runs on | Hostinger (one Node.js server) | Vercel |
| Database | MariaDB, starts empty | Supabase PostgreSQL, seeded by `pnpm db:seed-demo` |
| Sign-in | straight with Google | Google through Supabase Auth |
| Extras | — | `DEMO_MODE=true`: one‑click **"Masuk sebagai Admin Demo"**, banner, nightly reset (Vercel Cron → `/api/demo/reset`) |

Demo‑only features need **both** `DEMO_MODE=true` and a marker that only the demo seed writes to the database, so they can never run against production data.

**Workflow:** new features land on `demo` first, then get merged into `main` as a numbered version ([how releases work](./docs/releases.md), [changelog](./CHANGELOG.md)). Locally, `.env.dev` points at the demo database (safe to break; `pnpm dev`, Prisma and the scripts read it); production credentials stay in a gitignored `.env.prod`. Schema changes need a migration for each kind of database ([how](./docs/databases.md)): `pnpm db:deploy` applies them to the demo, and the production build (`pnpm build:hosting`) applies them to production.

---

## 📁 Project structure (key parts)

```
src/
├─ app/
│  ├─ (public)/            # storefront: home, product, gallery, contact, cart, my-orders
│  ├─ admin/               # dashboard, products, orders, reports, analytics, gallery, users, insights
│  ├─ api/                 # chat (AI stream), assistant, gallery image serving/upload, orders, products
│  ├─ opengraph-image.tsx  # dynamic OG card · robots.ts · sitemap.ts
│  └─ auth/                 # Google sign-in: callback (via Supabase) · google (straight, no Supabase)
├─ components/             # UI (Header, Chat widget, admin managers, Recharts wrappers…)
├─ lib/                    # sales-parser, sales-analytics, assistant (agent), auth, prisma…
└─ generated/prisma/       # generated Prisma client
evals/                     # assistant question set, graders and runner
prisma/                    # schema + migrations + seed
```

---

_Built as a portfolio project demonstrating full‑stack + AI integration on a real UMKM use case._
