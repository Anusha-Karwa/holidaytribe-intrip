# PROGRESS

## Phase checklist
- [x] Step Zero: folder, BUILD_SPEC.md, CLAUDE.md, PROGRESS.md, git init
- [x] Phase 0: Plan (approved: PGlite, defaults)
- [x] Phase 1: Foundations — monorepo, db (schema/migrations/pgvector/seed), shared (phase/money/time), adapters + mocks, auth, access control, health
- [ ] Phase 2: Mobile shell + Trip Home + Plan
- [ ] Phase 3: Offline-first
- [ ] Phase 4: Avni chat
- [ ] Phase 5: Support, severity, handover, Ops Console v1
- [ ] Phase 6: Booking edits
- [ ] Phase 7: Avni Guardian
- [ ] Phase 8: Feedback, scoring, referrals, suggestions, notifications
- [ ] Phase 9: Trip Story + analytics + KPI dashboard
- [ ] Phase 10: Deploy
- [ ] Phase 11: Polish and demo

## How to run
```bash
pnpm install && pnpm setup:env && pnpm db:seed && pnpm dev
curl localhost:3000/api/health
curl -X POST localhost:3000/api/auth/demo-login -H 'content-type: application/json' -d '{"persona":"priya"}'
```
Gates: `pnpm typecheck && pnpm lint && pnpm test`.

## Test counts
| Phase | shared | db | web | mobile |
|---|---|---|---|---|
| 1 | 32 | 11 | 34 | — |

## Known issues / environment notes
- Build runs in a cloud container: no iOS/Android simulator, so Maestro e2e and "real airplane mode" checks must be run on the user's machine/phone. Mobile is verified here via typecheck, Jest/RNTL and Expo web export.
- PGlite is single-process: stop `pnpm dev` before `pnpm db:seed`. The web app auto-migrates/seeds an empty PGlite DB.
- TypeScript pinned to 6.0.x: TS 7.0 is out but typescript-eslint supports `<6.1`.
- `supplier_items` review aggregates for the demo villas are seeded directly; per-review `feedback` rows come with the analytics seed (Phase 8/9). Scoring must not wipe these aggregates.
- Numeric score columns use `double precision` instead of `numeric` (Drizzle returns numeric as strings).
- Mock flight status rows are keyed by the trip-local date of departure.
- Indian consulate (Bali) contact is flagged `verifyBeforeLaunch`; restaurants and hospitals are flagged sample listings.
