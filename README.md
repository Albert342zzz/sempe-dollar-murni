# Sempe Dollar Murni — AI‑Integrated Company Profile & E‑Commerce

[![Live Demo](https://img.shields.io/badge/Live_Demo-Visit_Site-b8623d?style=for-the-badge&logo=vercel&logoColor=white)](https://sempe-dollar-murni.vercel.app/)
[![CI](https://github.com/Albert342zzz/sempe-dollar-murni/actions/workflows/ci.yml/badge.svg)](https://github.com/Albert342zzz/sempe-dollar-murni/actions/workflows/ci.yml)

A full‑stack web app for **Sempe Dollar Murni**, a real Indonesian UMKM (small business) making traditional crunchy *Sempe* snacks in Temanggung since 1986. It combines a public storefront, a full admin panel, and **three AI features** — built to showcase full‑stack + AI engineering.

> **🔗 Live demo:** **<https://sempe-dollar-murni.vercel.app/>**
> **Stack:** Next.js 16 · React 19 · TypeScript · Tailwind v4 · Prisma 7 · Supabase · Google Gemini

<!-- Add a screenshot or the generated OG image here, e.g.: ![Preview](./docs/preview.png) -->

---

## ✨ Highlights

### Storefront (public)
- Product catalog with **per‑flavor × per‑size pricing** (10 flavors, 8 sizes)
- Interactive flavor showcase (each flavor themed by its own accent color)
- Cart & WhatsApp checkout — **guests order via WhatsApp**, logged‑in users get a multi‑flavor cart + order history
- Gallery with an admin‑managed image manager
- Google OAuth login, responsive design, skeleton loading states, a11y (keyboard focus, skip‑link), SEO + dynamic OpenGraph image

### Admin panel
- **Dashboard** — KPIs, monthly sales, top flavors, a colorblind‑safe **pie chart** (palette validated, not eyeballed)
- **Products** — flavor × size price matrix editor
- **Orders** — status workflow (Baru → Diproses → Selesai → Dibatalkan)
- **Reports** — upload the owner's messy monthly **Excel** → parsed, analyzed, visualized
- **Analytics** — cross‑report trends, anomaly detection & forecasting
- **Gallery** — drag‑and‑drop reorder, upload with real progress bar, images auto‑resized
- **Users** — role management (USER / ADMIN)
- Web‑traffic **Insight** (WhatsApp‑click / product‑view tracking)

### 🧠 AI features (Google Gemini)
1. **"Mbak Sempe" chat assistant** — streaming customer‑service chat; the system prompt is built live from the DB (flavors + current prices), so answers are always accurate.
2. **Sales‑report insight** — upload an Excel of a month's sales → deterministic parser extracts the numbers → Gemini narrates a summary.
3. **Cross‑report analytics** — statistics across all months (growth, z‑score anomalies, linear‑regression forecast) → Gemini turns the findings into a readable analysis.

---

## 🧩 The key engineering principle: **hybrid AI — code computes, AI narrates**

Every number is calculated by deterministic code; the LLM only *interprets and phrases* pre‑computed, **anonymized aggregates**. This keeps results accurate and reproducible, protects privacy (no customer names/transactions ever leave the server), and stays comfortably within the Gemini free tier. Every AI feature also has a **template fallback** (toggle `USE_AI_INSIGHT=false`).

```
Excel upload ─► SheetJS parse ─► deterministic math (totals, anomalies, forecast)
                                        │  (aggregates only — no PII)
                                        ▼
                              Google Gemini  ─►  natural‑language narrative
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
                 │   Tailwind v4      admin guard)        (Gemini stream)  (driver adapter)    │
                 └────────────────────────────────────────────┬───────────────────┬────────────┘
                                                              │                   │
                                    Supabase Auth (Google) ◄──┘                   ▼
                                    Google Gemini API                    Supabase PostgreSQL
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
| Database | Supabase PostgreSQL + Prisma 7 (`@prisma/adapter-pg`) |
| Auth | Supabase Auth (Google OAuth) + `jose` JWT for admin |
| AI | Google Gemini via `@google/genai` (streaming chat + narration) |
| Charts | Recharts (validated colorblind‑safe palette) |
| Excel | SheetJS (`xlsx`) |
| Images | `sharp` (resize → WebP) |

---

## 🚀 Getting started

**Prerequisites:** Node 20+, `pnpm`, a Supabase project, and a (free) Google AI Studio API key.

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
See [`.env.example`](./.env.example) — `DATABASE_URL` / `DIRECT_URL` (Supabase), `AUTH_SECRET`, `NEXT_PUBLIC_SUPABASE_URL` / `_ANON_KEY`, `GEMINI_API_KEY`, and `NEXT_PUBLIC_SITE_URL`.

### First admin
New sign‑ups default to `USER`. Promote your account to `ADMIN` once via Prisma Studio (`pnpm prisma studio`) or SQL; afterwards roles are managed in **Admin → Pengguna**, where you can also **add a user by email before they have ever signed up** — the invite is consumed on their first Google login and the role applied automatically.

---

## ✅ Testing & CI

The deterministic core — the Excel **sales parser** and the **cross‑report analytics** (growth, z‑score anomalies, linear‑regression forecast) — is covered by **[Vitest](https://vitest.dev) unit tests**. These are exactly the parts where correctness matters most, and they run **fully offline** (the parser builds an in‑memory workbook; the analytics import to Prisma is stubbed), so no database or API key is needed.

```bash
pnpm test          # run once
pnpm test:watch    # watch mode
```

Every push and PR to `main` runs **lint → unit tests → production build** via [GitHub Actions](./.github/workflows/ci.yml). The build doubles as the type check (it resolves the Next.js generated types and native modules that a standalone `tsc` does not).

---

## ☁️ Deploy (Vercel)

1. Push to GitHub and import the repo in Vercel.
2. Add all env vars from `.env.example` (set `NEXT_PUBLIC_SITE_URL` to the Vercel URL).
3. Deploy. Migrations run against Supabase; `sharp` and the Gemini/Prisma routes run on the Node runtime.

### Demo environment

The same repo runs a second deployment for showcasing the admin panel with **fake data**:

| | Production | Demo |
|---|---|---|
| Vercel project | `sempe-dollar-murni` (branch `main`) | `sempe-dollar-murni-demo` (branch `demo`) |
| Database | real Supabase project | separate Supabase project, seeded by `pnpm db:seed-demo` |
| Extras | — | `DEMO_MODE=true`: one‑click **"Masuk sebagai Admin Demo"**, banner, nightly reset (Vercel Cron → `/api/demo/reset`) |

Demo‑only features need **both** `DEMO_MODE=true` and a marker that only the demo seed writes to the database, so they can never run against production data.

**Workflow:** new features land on `demo` first, then get merged into `main`. Locally, `.env.dev` points at the demo database (safe to break; `pnpm dev`, Prisma and the scripts read it); production credentials stay in a gitignored `.env.prod`. Schema changes must be applied to both databases:

```bash
pnpm db:deploy        # demo database (.env.dev)
pnpm db:deploy:prod   # production database (.env.prod)
```

---

## 📁 Project structure (key parts)

```
src/
├─ app/
│  ├─ (public)/            # storefront: home, product, gallery, contact, cart, my-orders
│  ├─ admin/               # dashboard, products, orders, reports, analytics, gallery, users, insights
│  ├─ api/                 # chat (Gemini stream), gallery image serving/upload, orders, products
│  ├─ opengraph-image.tsx  # dynamic OG card · robots.ts · sitemap.ts
│  └─ auth/callback         # OAuth callback (issues admin JWT when role = ADMIN)
├─ components/             # UI (Header, Chat widget, admin managers, Recharts wrappers…)
├─ lib/                    # sales-parser, sales-analytics, *-insight (Gemini), auth, prisma…
└─ generated/prisma/       # generated Prisma client
prisma/                    # schema + migrations + seed
```

---

_Built as a portfolio project demonstrating full‑stack + AI integration on a real UMKM use case._
