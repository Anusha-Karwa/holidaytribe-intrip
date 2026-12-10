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

## Decisions
- (Phase 0) Gemini defaults: fast `gemini-3.5-flash-lite`, smart `gemini-3.8-flash`, embed `gemini-embedding-001` @ 768 dims — to be re-verified (function calling) in Phase 4.
- (Phase 0) Local DB = PGlite until a Neon URL is provided.
