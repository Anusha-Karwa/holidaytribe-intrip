# Holiday Tribe · In-Trip Companion (MVP)

> _"Avni planned your trip. Now she travels with you."_

Monorepo for Holiday Tribe's post-payment companion: an Expo mobile app, a Next.js web app (API + Ops Console),
Postgres (Neon, or PGlite locally) with pgvector, and the Avni AI assistant (Google Gemini, mocked by default).
The full specification is in [`BUILD_SPEC.md`](./BUILD_SPEC.md); build status is in [`PROGRESS.md`](./PROGRESS.md).

## Quick start (no keys needed)

Requirements: Node 22+, pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm setup:env        # creates apps/web/.env with random secrets, PGlite, all mocks, demo mode on
pnpm db:seed          # migrates + seeds the local PGlite DB (.pglite/)
pnpm dev              # web/API on http://localhost:3000
```

Check it: `curl localhost:3000/api/health` → `{"ok":true,"db":{"ok":true,"driver":"pglite"},…}`.

> PGlite is a single-process database. Stop `pnpm dev` before running `pnpm db:seed` or `pnpm db:reset`.
> If the PGlite DB is empty, the web app migrates and seeds it automatically on first request.

## Workspace

| Path              | What                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `apps/web`        | Next.js App Router: REST/streaming API, Ops Console (Phase 5+), `/r/[code]` referral landing |
| `apps/mobile`     | Expo app (Phase 2+)                                                                          |
| `packages/shared` | Pure, tested business logic shared by app, API and console (phase, money, time, …)           |
| `packages/db`     | Drizzle schema, migrations, seed, Neon/PGlite client factory, pgvector `match_kb`            |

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

| Service          | Default                                                       | Real adapter                 |
| ---------------- | ------------------------------------------------------------- | ---------------------------- |
| Weather          | **Open-Meteo (real, no key)**; mock fallback when unavailable | ✓                            |
| LLM / embeddings | mock (deterministic)                                          | Gemini — Phase 4             |
| SMS              | mock (`sms_log`)                                              | Twilio — Phase 5             |
| Payments         | mock sheet                                                    | Razorpay test mode — Phase 6 |
| Flights          | mock (`mock_flight_status`)                                   | AviationStack — Phase 7      |
| Push             | mock (`notifications_log`)                                    | Expo push — Phase 8          |
| Storage          | mock (`file_blobs` + signed `/api/files/:id` URLs)            | Vercel Blob — Phase 10       |
| Suppliers        | mock (`supplier_price_rules`)                                 | — (out of scope)             |
