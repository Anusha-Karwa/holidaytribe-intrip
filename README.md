# Holiday Tribe · In-Trip Companion (MVP)

> _"Avni planned your trip. Now she travels with you."_

Monorepo for Holiday Tribe's post-payment companion: an Expo mobile app, a Next.js web app (API + Ops Console),
Postgres (Neon, or PGlite locally) with pgvector, and the Avni AI assistant (Google Gemini, mocked by default).
The full specification is in [`BUILD_SPEC.md`](./BUILD_SPEC.md); build status and known limitations are in
[`PROGRESS.md`](./PROGRESS.md). The 6-minute demo is in [`DEMO.md`](./DEMO.md) and deployment in [`DEPLOY.md`](./DEPLOY.md).

| Trip Home (in trip)                               | Avni Guardian                                        | Price Card                                         | Offline answers                                        | Trip Story                                         |
| ------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------- |
| ![In-trip home](docs/screenshots/app-in-trip.png) | ![Guardian alert](docs/screenshots/app-guardian.png) | ![Price card](docs/screenshots/app-price-card.png) | ![Avni offline](docs/screenshots/app-avni-offline.png) | ![Trip Story](docs/screenshots/app-trip-story.png) |

| Ops: SEV1 ticket with 60 s countdown                 | Ops: supplier reviews                        | Ops: KPIs                              |
| ---------------------------------------------------- | -------------------------------------------- | -------------------------------------- |
| ![SEV1 ticket](docs/screenshots/ops-sev1-ticket.png) | ![Reviews](docs/screenshots/ops-reviews.png) | ![KPIs](docs/screenshots/ops-kpis.png) |

## Live demo

- **Traveller app (web):** https://holidaytribe-app.vercel.app — pick a persona on the sign-in screen (demo mode), or use OTP `123456`.
- **Ops Console:** https://holidaytribe-intrip.vercel.app/login — sign in as the demo ops or admin persona.
- **Health:** https://holidaytribe-intrip.vercel.app/api/health

Both deploy from `main` on every push (Vercel, Singapore region, Neon free tier). All outside services run on their mocks; `DEMO.md` is the click-through script.

## Quick start (no keys needed)

Requirements: Node 22+, pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm setup:env        # creates apps/web/.env with random secrets, PGlite, all mocks, demo mode on
pnpm db:seed          # migrates + seeds the local PGlite DB (.pglite/)
pnpm dev              # web/API on http://localhost:3000
```

Check it: `curl localhost:3000/api/health` → `{"ok":true,"db":{"ok":true,"driver":"pglite"},…}`.

> PGlite is a single-process database. Stop `pnpm dev` before running `pnpm db:seed` or `pnpm db:reset`
> (or use **Trips → Reset demo data** in the Ops Console while it runs).
> If the PGlite DB is empty, the web app migrates and seeds it automatically on first request.

### The app

```bash
cp apps/mobile/.env.example apps/mobile/.env   # set EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:3000
pnpm --filter @ht/mobile start                  # scan the QR code with Expo Go
```

Or in a browser: `pnpm --filter @ht/mobile export:web && npx serve apps/mobile/dist -l 8081`. Sign in with
**Continue as Priya (Bali family)**. The ⚙ next to the greeting opens Settings and the Demo panel (jump the clock,
force offline). The Ops Console is at <http://localhost:3000/login>.

## Workspace

| Path              | What                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `apps/web`        | Next.js App Router: REST/streaming API, Ops Console, `/r/[code]` referral landing, crons  |
| `apps/mobile`     | Expo app (expo-router, offline-first SQLite pack, EN/HI)                                  |
| `packages/shared` | Pure, tested rules: phase, triage, editRules, guardianRules, scoring, nudgeRules, kpis, … |
| `packages/db`     | Drizzle schema, migrations, seed, Neon/PGlite client factory, pgvector `match_kb`         |

## Scripts

| Command                                      | Does                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| `pnpm dev`                                   | Run apps in dev mode                                                           |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Gates for every phase (Turborepo)                                              |
| `pnpm db:generate`                           | Generate a migration from `packages/db/src/schema.ts` and embed it for runtime |
| `pnpm db:migrate`                            | Apply migrations (Neon uses `DATABASE_URL_UNPOOLED`)                           |
| `pnpm db:seed`                               | Migrate + idempotent demo seed (dates relative to today)                       |
| `pnpm db:reset`                              | Delete the local PGlite DB                                                     |
| `pnpm setup:env`                             | Create `.env` files from the examples (never overwrites)                       |
| `pnpm db:seed:analytics`                     | Add 120 demo trips (`HT-DEMO-…`) so `/kpis` has data                           |
| `pnpm demo:e2e`                              | Click through the whole DEMO.md script in headless Chromium (see DEMO.md)      |

## Demo accounts (DEMO_MODE only)

| Who                                 | How to sign in                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| Priya Sharma (Bali, trip lead)      | phone `+919810000001`, OTP `123456`, or `POST /api/auth/demo-login {"persona":"priya"}` |
| Rohit Sharma (Bali, co-traveller)   | `+919810000002` / persona `rohit`                                                       |
| Arjun Nair (Thailand, lead)         | `+919810000003` / persona `arjun`                                                       |
| Meera Nair (Thailand, co-traveller) | `+919810000004` / persona `meera`                                                       |
| Rahul Verma (ops agent)             | `ops1@demo.holidaytribe` / `demo1234`                                                   |
| Admin                               | `admin@demo.holidaytribe` / `demo1234`                                                  |

Demo passwords and OTP are for local/demo data only. Never reuse them on a real deployment.

## Switching to Neon

1. Create a free project at [neon.tech](https://neon.tech) (pgvector is available on all projects).
2. In `apps/web/.env` set `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct).
3. `pnpm db:seed` (runs migrations first). Nothing else changes: the same Drizzle schema runs on both.

## Outside services

Every service sits behind an adapter in `apps/web/lib/adapters/` with a mock that is used when its `MOCK_*` flag
is on or its key is missing. `GET /api/health` shows which implementation each adapter is using.

| Service          | Default                                                                         | Real adapter                                                   |
| ---------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Weather          | **Open-Meteo (real, no key)**; `MOCK_WEATHER=true`/`rainy` for a fixed forecast | ✓                                                              |
| LLM / embeddings | mock (deterministic, plan-based)                                                | Gemini (`GEMINI_API_KEY`, `MOCK_LLM=false`) — not yet run live |
| SMS              | mock (`sms_log`)                                                                | Twilio (`MOCK_SMS=false`) — not run live                       |
| Payments         | mock sheet                                                                      | Razorpay test mode (`MOCK_PAYMENTS=false`) — not run live      |
| Flights          | mock (`mock_flight_status`)                                                     | not built (AviationStack quota too small)                      |
| Push             | mock (`notifications_log` + local notifications)                                | Expo push (`MOCK_PUSH=false`, needs EAS project id)            |
| Storage          | Postgres `file_blobs` + signed, short-lived `/api/files/:id` URLs               | Vercel Blob not built                                          |
| Suppliers        | mock (`supplier_price_rules`)                                                   | — (out of scope)                                               |
