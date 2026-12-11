# PROGRESS

## Phase checklist

- [x] Step Zero: folder, BUILD_SPEC.md, CLAUDE.md, PROGRESS.md, git init
- [x] Phase 0: Plan (approved: PGlite, defaults)
- [x] Phase 1: Foundations — monorepo, db (schema/migrations/pgvector/seed), shared (phase/money/time), adapters + mocks, auth, access control, health
- [x] Phase 2: Mobile shell + Trip Home + Plan (auth, onboarding, 3 Trip Home phases, Plan/booking detail, driver card, documents, visa, destination kit, inbox, settings + demo panel; later-phase routes stubbed)
- [x] Phase 3: Offline-first (SOS logged-out/offline + bundled fallback, Help sheet → ticket or SMS, ticket chat with outbox, offline Avni via FAQ + device triage, server de-dup by clientMessageId, pack reminders 7d/24h, Maestro flows). Triage (§10.2) built early here: 56 tests
- [x] Phase 4: Avni chat (NDJSON streaming `/api/avni/chat`, 13 tools, spec prompt, SEV1 bypass, mock LLM with EN/Hinglish/Hindi intents, Gemini adapter (function calling + thought signatures, JSON mode, 768-d embeddings), KB search, token logging, 15 scripted conversations + agent-rule tests). editRules (§9, 43 tests) and the quote service were built here because Avni's edit tools need them. **Gemini not yet run live: needs GEMINI_API_KEY** (adapter verified against a faked HTTP stream)
- [x] Phase 5: Support, severity, handover, Ops Console v1 (ops APIs: queue/claim/reply/resolve/escalate/sms/credit; SLA sweep via `/api/cron/sla` + the console poll; inbound SMS webhook (Twilio signature check, form/JSON) + simulator; Twilio REST adapter; Ops Console: login, queue with SEV1 banner/flash/sound/60 s countdown, ticket view, SMS page, trips list + trip page with visa control and demo clock). Acceptance checked in Chromium: Avni SEV1 → queue in ~0.5–2.4 s, claim → reply shows in the app chat, simulated SMS → ticket
- [x] Phase 6: Booking edits (APIs: options per booking, evaluate, quote, requote, pay, confirm, cancel, GET; supplier apply with booking/timeline/pack/push/chat updates; failure → auto-refund + apology + SEV3 ticket; ops quotes for agent-led requests; Razorpay test adapter + hosted `/pay/[editId]` checkout; mobile "Change this" screen, Price Card with re-quote warning, mock payment sheet, pending/confirmed/failed states; Ops `/edits` page). Checked in Chromium on the Expo web build: extra night → Price Card → test payment → confirmed; change hotel → expert quote from the console → Price Card
- [x] Phase 7: Avni Guardian (`@ht/shared/guardianRules` with 19 tests: arrival/departure delay re-timing, cancellation → SEV2, driver late → SEV1 at night at airports with plan B, rain ≥ 70% swap offer, watch windows, SMS when unseen 10 min, source disagreement, "took a taxi" → refund check; Guardian runner + `/api/cron/guardian`; dedupe per status; auto re-time never compounds; push + chat + SMS + timeline; ops simulator on the trip page; rain swap goes through the normal Price Card (swapped activity credited). Checked in Chromium: simulator delay → traveller alert → timeline "by Avni Guardian")
- [x] Phase 8: Feedback, scoring, referrals, suggestions, notifications (`@ht/shared/scoring` with the 4.42 / 4.58 example, recency 0.5, verified-only, red flag and remove-from-defaults; `@ht/shared/nudgeRules` with referral eligibility (24 h after SEV1/SEV2, ≤ 2 rating, open ticket, one per phase), add-on scoring (+3/+2/+2/+1/−5/−3, ≥ 4, one a day, not 22–08), next-trip table, feedback ask schedule (one a day, skip during open tickets) and push quiet hours 22–07 (Guardian SEV1/SEV2 and ticket replies exempt); feedback flow with mock/Gemini tagging, low rating → "fix it now" SEV3 ticket; supplier rescoring on every review + `/api/cron/scoring`; `/api/cron/feedback-scheduler`; Ops `/reviews` with review-card preview + "travellers like you" + referrals (Mark booked → ₹1,500 credit + push); Travel Circle screen; `/r/[code]` landing; Trip Home feedback ask + one nudge card; Expo push adapter (`MOCK_PUSH=false`). Checked in Chromium: ops "Run feedback asks" → app prompt → 2★ + tags + Hinglish comment → fix-it ticket → `/reviews`; landing sign-up → Mark booked → app shows ₹1,500 credit)
- [x] Phase 9: Trip Story + analytics + KPI dashboard (`@ht/shared/kpis` (9 tests): North Star = completed trips rated ≥ 4 with no SEV1/SEV2 SLA breach, human contacts per trip, SEV1 median first reply, attach revenue, repeat/referral share, health metrics with the 70% dismiss guardrail, LLM ₹ per trip from token logs (`LLM_COST_INR_PER_1K_INPUT/_OUTPUT`); `pnpm db:seed:analytics` (120 `HT-DEMO-` trips, removable, hidden from working lists and the feedback scheduler); Ops `/kpis` with range/destination filters, "Demo data" badge, 4 Recharts charts each with a table view; Trip Story: up to 12 photos (stay on device), auto stats (days, cities, experiences, haversine km), SVG route map, full-screen preview with slow zoom + per-day captions + removable end card, share card via view-shot + share sheet with the referral link, `story_shared` event. Checked in Chromium: `/kpis` with tooltips; Expo web story: pick 3 photos → preview → end card → share copies text + link)
- [~] Phase 10: Deploy — prepared, not deployed (needs your Neon + Vercel accounts): `DEPLOY.md` runbook, `apps/web/vercel.json` (root install, migrate on build, daily crons for scoring + feedback asks), cron-job.org table for guardian (5 min) + SLA (1 min), `apps/mobile/eas.json` preview APK profile, env guard (Vercel without `DATABASE_URL` fails fast). `next build` passes locally
- [x] Phase 11: Polish and demo — `DEMO.md` (exact clicks for the §19 script) + `scripts/demo-e2e.cjs` (`pnpm demo:e2e`) that clicks the whole script in headless Chromium; it ran end to end repeatedly with mocks on, 0 page/console errors (SEV1 in the Ops queue in ~0.5–0.65 s). Ops **Reset demo data** (`POST /api/ops/demo/reset`, DEMO_MODE only). Fixes found by the run: Settings had no on-screen entry (⚙ next to the greeting), offline banner covered the header (now in flow; hidden on Avni which has its own note), "Coming up" items from another day now show the date, Avni chat kept local copies of a turn after the server had it (ops replies appeared above the message they answered), AA contrast (text-safe `avniInk`/`successInk`/`warningInk`, dark text on coral buttons, app + console), `MOCK_WEATHER=rainy` for a repeatable demo. Trip Home from cache: ~0.39 s cold page load offline, ~40 ms tab switch (Expo web build). README with screenshots. **Not done: the run with Gemini on (needs `GEMINI_API_KEY`)**

## How to run

```bash
pnpm install && pnpm setup:env && pnpm db:seed && pnpm dev
curl localhost:3000/api/health
curl -X POST localhost:3000/api/auth/demo-login -H 'content-type: application/json' -d '{"persona":"priya"}'
```

Gates: `pnpm typecheck && pnpm lint && pnpm test`.

## Test counts

| Phase | shared | db  | web | mobile |
| ----- | ------ | --- | --- | ------ |
| 1     | 32     | 11  | 34  | —      |
| 2     | 45     | 11  | 52  | 9      |
| 3     | 101    | 11  | 58  | 18     |
| 4     | 144    | 11  | 86  | 18     |
| 5     | 144    | 11  | 98  | 18     |
| 6     | 144    | 11  | 107 | 19     |
| 7     | 163    | 11  | 114 | 19     |
| 8     | 203    | 11  | 125 | 20     |
| 9     | 212    | 12  | 129 | 26     |
| 11    | 212    | 12  | 131 | 26     |

## Known issues / environment notes

- Guardian flight checks use the mock flight adapter (AviationStack adapter not built: free quota is tiny; `shouldCallRealFlightApi` limits calls to flights within 6 h if it is added). Rain uses real Open-Meteo unless the simulator sets an override.
- Vercel Hobby cron is daily at most: run `/api/cron/guardian` every 5–15 min from an external free pinger, or use the ops simulator's "Run Guardian now" in demos.

- Price holds (`quoteExpiresAt`) use real time, not the demo trip clock.
- Razorpay: only the server side and the hosted checkout page were built; they need `RAZORPAY_KEY_ID/SECRET` (test mode) and `MOCK_PAYMENTS=false` and were not run against Razorpay here. Without keys the app uses the mock payment sheet.
- Supplier apply runs after the response via Next `after()` (falls back to inline outside a request, e.g. tests). The mock supplier takes ~2 s.

- SLA re-paging runs every time the Ops Console polls the queue (every 2 s) and from `/api/cron/sla`. Vercel Hobby cron runs at most once a day, so in production either keep a console open or point a free external pinger (e.g. cron-job.org) at `/api/cron/sla` with `Authorization: Bearer $CRON_SECRET`.
- `/api/sms/inbound` with mock SMS only accepts requests in DEMO_MODE or from ops; with Twilio it checks `X-Twilio-Signature` against `PUBLIC_WEB_URL/api/sms/inbound`.

- Maestro flows (`apps/mobile/.maestro/`) need a device or simulator; they were not run here. The same paths were checked in headless Chromium against the Expo web build (force offline → Plan/Kit/Avni offline answers, logged-out SOS, Help → ticket chat).

- Expo web build: `pnpm --filter @ht/mobile export:web`; verified with headless Chromium (login → Trip Home → Plan → Kit → Settings → Documents → Visa → Inbox, no console errors). CORS for the web build lives in `apps/web/proxy.ts` (`CORS_ORIGINS`; localhost/LAN allowed in dev).
- Seed ids are UUID-shaped but not RFC-variant: validate ids with `z.guid()`, not `z.uuid()`.

- Build runs in a cloud container: no iOS/Android simulator, so Maestro e2e and "real airplane mode" checks must be run on the user's machine/phone. Mobile is verified here via typecheck, Jest/RNTL and Expo web export.
- PGlite is single-process: stop `pnpm dev` before `pnpm db:seed`. The web app auto-migrates/seeds an empty PGlite DB.
- TypeScript pinned to 6.0.x: TS 7.0 is out but typescript-eslint supports `<6.1`.
- `supplier_items` review aggregates are seeded as an _imported baseline_ (`imported_review_count/rating_sum/tags`, counted as recent + verified); app feedback is added on top on every rescore. Two extra Ubud premium hotels are seeded so the segment prior is 4.3 (spec example: new villa 4.42 < established 4.58).
- Quiet hours hold routine pushes in the in-app inbox only (not re-sent at 07:00). Referral pushes have no trip, so no quiet-hours check.
- `/api/r/[code]` sign-up limiter is in-memory per instance (fine for the MVP; use a shared store at scale).
- Quick "All good with your room?" answers are stored but don't move a hotel's score (binary, not a rating).
- Expo remote push needs an EAS projectId in `app.json` (`extra.eas.projectId`); without it the app uses local notifications and the inbox.
- Numeric score columns use `double precision` instead of `numeric` (Drizzle returns numeric as strings).
- Mock flight status rows are keyed by the trip-local date of departure.
- KPI dashboard shows seeded demo data whenever `HT-DEMO-` trips exist (badge on the page); remove with `clearAnalyticsSeed` / re-run `pnpm db:reset && pnpm db:seed`. After seeding from the CLI, restart `pnpm dev` (PGlite file is single-process).
- Trip Story share: Android uses expo-sharing (image; the referral text goes in the dialog title), iOS uses the share sheet (image + text), web copies the text + link when `navigator.share` is missing. The card image can't be captured on web.
- A Guardian "driver late" event and the traveller's own "driver nahi aaya" message are two queue items (SEV2 guardian + SEV1 chat); ops resolve both. Linking them is a follow-up.
- The demo e2e script uses the Expo **web** build; on the web build the SOS "Alert Holiday Tribe" has no SMS app, so the alert is queued and reaches Ops once online (on a phone the SMS composer opens instead).
- Live weather (Open-Meteo) changes which add-on wins on Day 3 (clear → snorkelling, which is over the ₹25,000 self-serve limit and goes to an expert); use `MOCK_WEATHER=rainy` for presentations.
- Indian consulate (Bali) contact is flagged `verifyBeforeLaunch`; restaurants and hospitals are flagged sample listings.

## Phase 10 — deployed (2026-12-11)

- Web (API + Ops Console): https://holidaytribe-intrip.vercel.app (Vercel, region sin1, Neon free tier in Singapore). The build migrates and seeds an empty database when `DEMO_MODE=true`.
- Traveller app (Expo web): https://holidaytribe-app.vercel.app (`apps/mobile/vercel.json`); the API allows it via `CORS_ORIGINS`.
- `pnpm demo:e2e` with `WEB_URL`/`APP_URL` pointing at the live sites: all 10 steps pass, no page errors (SEV1 reached the queue in 508 ms).
- Not set up: cron-job.org pingers for `/api/cron/guardian` (5 min) and `/api/cron/sla` (1 min). The Ops Console sweeps SLA on each queue poll and trips have "Run Guardian now"; Vercel runs the two daily crons.
- Still mocked: Gemini (add `GEMINI_API_KEY` + `MOCK_LLM=false` in the Vercel project, then `POST /api/ops/kb/reembed`), Twilio, Razorpay, push.
