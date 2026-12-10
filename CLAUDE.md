# CLAUDE.md — Holiday Tribe In-Trip Companion (project memory)

**Source of truth:** `BUILD_SPEC.md` (read it at the start of every session). Progress lives in `PROGRESS.md`.

## Stack

- Monorepo: pnpm workspaces + Turborepo, TypeScript strict, ESLint + Prettier.
- `apps/mobile`: Expo (expo-router), TanStack Query, Zustand, i18next (EN/HI), expo-sqlite offline pack.
- `apps/web`: Next.js App Router (API + Ops Console + `/r/[code]`), Tailwind + shadcn/ui, Recharts.
- `packages/db`: Drizzle schema + migrations + seed; client factory picks Neon (`DATABASE_URL`) or PGlite (+vector) when empty.
- `packages/shared`: pure TS business logic (phase, editRules, triage, scoring, nudgeRules, guardianRules, money, time) + zod.
- AI: Google Gemini via `@google/genai`; models from env. Mock LLM by default.

## Key rules

- Runs with NO keys except optionally `DATABASE_URL`; every outside service behind an adapter with a mock (auto-mock when key missing).
- AI never invents booking facts — all facts via tool calls. Avni never applies changes; only the traveller's tap.
- SEV1 keywords skip the LLM (rules first). Triage runs on server and device.
- Money = integer paise, `Intl.NumberFormat('en-IN')`. Time = UTC stored, trip-local shown with IST secondary.
- Access control in API: `requireTripMember(tripId, role?)`; only `lead` edits; ops/admin see all.
- All copy in `locales/{en,hi}.json`. Never hard-code secrets; commit only `.env.example`.
- Phase workflow: build → typecheck/lint/test → update PROGRESS.md + CLAUDE.md → commit → STOP and report.

## Conventions (from Phase 1)

- Workspace packages are consumed as TS source (`main: src/index.ts`); Next uses `transpilePackages`.
- DB columns: camelCase in TS, snake_case in SQL (`casing: 'snake_case'`). Enums are text enums from `@ht/shared/enums`.
- Schema change → `pnpm db:generate` (drizzle-kit + embeds SQL into `packages/db/src/migrations.generated.ts`; never read the FS at runtime).
- Seed ids are deterministic: `sid('booking:<seedKey>')`, `TRIP_IDS`, `PERSONAS` from `@ht/db/seed`.
- Route handlers: wrap with `route()`, validate with `parseJson(req, zodSchema)`, auth with `requireAuth` + `requireTripMember`. Errors are `HttpError`; never leak stacks.
- Effective trip time: `tripNow(db, tripId)` (demo clock aware). Never trust the phone clock.
- Adapters: `adapters()` registry; `setAdapterOverrides()` in tests. Files only via signed URLs (`signFileUrl`).
- Web tests call route handlers directly against in-memory PGlite (`PGLITE_DIR=memory://`, see vitest.config.ts).

## Conventions (from Phase 2)

- Mobile: screens in `apps/mobile/app` (expo-router), UI kit in `src/components/ui.tsx`, data hooks in `src/features/trip.ts` (offline-first `usePack`). `api()` waits for auth hydration, throws `OfflineError` when offline / force-offline.
- Platform splits use `.web.ts` files (secure store, SQLite, files). RNTL 14: `await render(...)`, `await fireEvent.press(...)`.
- Client analytics go through `POST /api/analytics` with an allow-list of event names: add new names there.
- `pnpm-workspace` uses `node-linker=hoisted` (Expo requirement).

## Conventions (from Phase 3)

- Triage lives in `@ht/shared/triage` (rules first; `askModel` when no rule matched; `fallbackSeverity` when there is no model). Help-sheet issues: `HELP_ISSUES` + `helpSeverity`.
- SMS fallback format: `formatSupportSms` / `parseSupportSms` (shared, tested).
- Tickets: `lib/services/tickets.ts` (`createTicket` is idempotent on the first message's `clientMessageId`; SEV1 gets a fixed safety reply, never LLM text). SLA: SEV1 60 s, SEV2 10 min, SEV3 2 h.
- Chat protocol: `@ht/shared/chat` (`ChatEvent` NDJSON, `UiCard`). Mobile streams with `expo/fetch` (`src/features/avniStream.ts`).
- Pure mobile logic (sos.ts, offlineAnswer.ts) must not import `features/trip.ts` (it pulls expo-notifications into tests).

## Conventions (from Phase 4)

- AI lives in `apps/web/lib/ai/`: `prompts/avni.ts` (spec prompt verbatim), `context.ts`, `tools.ts` (13 declarations + `executeTool` + `escalate`), `agent.ts` (`runAvniTurn`), `mockLlm.ts`, `kb.ts`.
- The mock LLM is plan-based: `planFor(text)` → tool calls → templated reply from tool results only. Add an intent there, plus a scripted test in `test/avni.test.ts`.
- Query embeddings must match the stored chunks' `embedding_model` (`embedQuery`). After adding a Gemini key: `POST /api/ops/kb/reembed` (admin).
- Gemini 3 function calling: model turns are replayed verbatim (`ChatMessage.raw`) to keep thought signatures.
- Edits: `@ht/shared/editRules` (pure) + `lib/services/edits.ts` (`evaluate`, `quote`, `allowedEdits`). Agent-led requests open a SEV3 ticket with a system note.

## Conventions (from Phase 5)

- Ops logic lives in `lib/services/ops.ts` (`listQueue`, `claimTicket`, `replyTicket`, `resolveTicket`, `escalateTicket`, `smsTraveller`, `goodwillCredit` (ops ≤ ₹5,000, admin more), `sweepSla`). Inbound SMS: `lib/services/smsInbound.ts` (`handleInboundSms`; phone match on the last 10 digits).
- Ops APIs: `requireAuth(req, ['ops','admin'])`. Cron: `requireCron(req)` (Bearer or `x-cron-secret`).
- Ops Console pages live in `app/(console)/` (server layout guards with `requireOpsPage()`); client components poll with `usePoll` / `opsFetch` from `lib/opsClient.ts` (cookie auth). UI primitives: `components/ui.tsx` (shadcn-style, cva + tailwind-merge, theme tokens).
- Claim → `human_active` + a system "X has joined" message with an `escalation_card` (agentName). Ops replies are `sender: 'ops'`; SMS tickets also go out by SMS.
- Effects must use block bodies: `scrollIntoView` returns a Promise in new Chromium, which React treats as a cleanup.

## Conventions (from Phase 6)

- Edit lifecycle lives in `lib/services/editFlow.ts`: `requote` (fresh price; `changed` → app shows the warning and asks again; creates the payment order when money is due) → `pay` / `confirmFree` → `pending_supplier` → `applyEdit` (via `scheduleApply`) → `confirmed` | `refunded` / `failed` (+ SEV3 ticket). Ops quotes: `opsQuote`.
- Edit routes check access with `editAccess(db, claims, editId, 'lead'?)`. Only the lead can quote/pay/confirm; any member can view.
- Payments: mock sheet posts `{ payment: { orderId, status: 'success'|'failed' } }`; Razorpay posts the checkout fields to `/api/edits/:id/pay-callback` (the signature is the auth).
- Tests that apply edits override suppliers: `setAdapterOverrides({ suppliers: mockSuppliers(getDb, { applyDelayMs: 0 }) })`.

## Conventions (from Phase 7)

- Guardian: rules in `@ht/shared/guardianRules` (pure); runner in `lib/services/guardian.ts` (`runGuardianForTrip`, `runGuardian`, `simulate`, `resetGuardian`, `handleTravellerFixedIt`). Events dedupe on `data.key`; re-timed transfers keep `details.guardian.originalStartAt` (used for later re-times and reset).
- Guardian tickets use channel `guardian` and a system first message. Every event also posts an Avni chat message and pushes to all members; SMS to the lead when unseen > 10 min in-trip.
- Cards can ask for a change with `confirm_card` action `request_edit` (`payload: { kind, payload }`); the app calls `/api/edits/quote` and opens the Price Card (`src/features/requestEdit.ts`).

## Conventions (from Phase 8)

- Feedback: `lib/services/feedback.ts` (`submitFeedback` → AI tags (Gemini JSON mode, keyword fallback; only comment + rating are sent) → rescore; `openFeedbackTicket` for "fix it now"; `runFeedbackScheduler(ForTrip)`; `feedbackPrompts`). Asks are `nudges` rows with `kind: 'feedback'` and `payload.key = <bookingId|trip>:<stage>`.
- Scoring: pure in `@ht/shared/scoring`; `recomputeSupplier` = imported baseline + verified app reviews; prior from established peers (n ≥ 5) in the same type + city + band.
- Nudges: `lib/services/nudges.ts` `selectNudge` returns at most one card (referral → add-on → next trip) and keeps today's card stable; rules in `@ht/shared/nudgeRules`. Referral ticket-recency uses the real clock (tickets are stamped in real time even in demo mode). Add-on "See details" calls `requestEdit(payload.request)` → Price Card.
- Push goes through `adapters().push` which is wrapped by `withQuietHours`: pass `data.tripId` + `data.kind` (+ `severity` for Guardian) on every push.
- Referrals: `lib/services/referrals.ts` (`ensureReferralCode`, `landingSignup`, `markReferralBooked` (idempotent, credits once)). Friends' phones are masked for the referrer.

## Conventions (from Phase 9)

- KPIs: pure maths in `@ht/shared/kpis` (`summarize`, `monthlySeries`, `byDestination`); facts are loaded in `lib/services/kpis.ts` (`tripFacts`). Add a KPI there + a test, then a tile in `app/(console)/kpis/KpiBoard.tsx`.
- Analytics demo data: `seedAnalytics` / `clearAnalyticsSeed` (`HT-DEMO-` trip codes, `+9199000` phones). Working lists (ops trips, edits, feedback scheduler/list) must exclude `HT-DEMO-` trips.
- Charts (Ops Console): Recharts, palette `#257de0`, `#f47230`, `#00b894` in that fixed order, one axis per chart, legend above the plot for ≥ 2 series, and a "Show table" under every chart.
- Trip Story: pure helpers in `apps/mobile/src/features/story.ts` (stats, route map projection, day captions; bookings use 1-based `dayIndex`). Photos never leave the device.

## Conventions (from Phases 10–11)

- Deploy: `apps/web/vercel.json` (root install, `db:migrate` on build, daily crons); frequent crons via cron-job.org (see `DEPLOY.md`). On Vercel the app refuses to start without `DATABASE_URL`.
- Demo: `DEMO.md` is the script; `pnpm demo:e2e` (`scripts/demo-e2e.cjs`) must keep passing — update it when copy/testIDs change. `POST /api/ops/demo/reset` re-seeds (DEMO_MODE only).
- Colours: brand tokens (`avni`, `success`, `warning`) are for fills and icons; text uses `avniInk` / `successInk` / `warningInk` (mobile tokens, `text-*-ink` in the console). Text on coral fills is dark (`onAvni`), never white.
- Settings (and the Demo panel) open from the ⚙ in `HomeTitle` on Trip Home.

## Decisions

- (Phase 0) Gemini defaults: fast `gemini-3.5-flash-lite`, smart `gemini-3.8-flash`, embed `gemini-embedding-001` @ 768 dims — to be re-verified (function calling) in Phase 4.
- (Phase 0) Local DB = PGlite until a Neon URL is provided.
- (Phase 1) TypeScript 6.0.x (typescript-eslint peer range). ESLint 10 flat config at repo root.
- (Phase 1) Neon driver: `drizzle-orm/neon-serverless` Pool (WebSocket; supports transactions). PGlite + `@electric-sql/pglite-pgvector`.
- (Phase 1) Small custom migration runner (`__ht_migrations`) shared by both drivers.
- (Phase 1) JWT HS256 via jose; access 1d, refresh 30d; ops also get an httpOnly cookie. Dev without JWT_SECRET uses a random per-process secret (prod requires it).
- (Phase 5) shadcn/ui pattern without the CLI: primitives written by hand in `components/ui.tsx` (same cva/clsx/tailwind-merge approach), so Tailwind v4 tokens stay ours.
- (Phase 1) Mock OTP `123456` whenever SMS is mocked; `demoHint` only returned in DEMO_MODE.
