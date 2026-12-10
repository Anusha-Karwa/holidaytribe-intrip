# MISSION: Build the Holiday Tribe In-Trip Companion App (MVP)

You are the lead engineer. Build a working MVP of Holiday Tribe's in-trip companion app: an Expo mobile app, a Next.js web app (API + Ops Console), a Neon Postgres database, and an AI assistant ("Avni") powered by Google Gemini.

## STEP ZERO (do this before anything else)

1. Create the project folder `holidaytribe-intrip` in the current directory (if the current directory is already empty, use it) and `cd` into it.
2. Save **this entire message, word for word**, as `BUILD_SPEC.md` in the project root. It is the single source of truth for this build. Future sessions will re-read it.
3. Create `CLAUDE.md` (short project memory: stack, key rules, decisions) and `PROGRESS.md` (phase checklist, how to run, known issues).
4. Read the whole spec, then reply with **Phase 0: the plan** (Section 20) and wait for my "OK".

## HOW YOU WORK (rules for the whole build)

1. Build in the 11 phases of Section 20, **in order**. At the end of each phase: run typecheck, lint and tests; run the apps; update `PROGRESS.md` and `CLAUDE.md`; then **STOP** and give me a short report (what works, exact commands to try it, test results, known issues, what you need from me). Wait for "continue".
2. **Use only free tools and free tiers** (Section 4). Ask before adding anything paid.
3. **The app must run with NO API keys except the Neon database URL.** Every other outside service has a mock adapter (Section 4.4). If I haven't given you `DATABASE_URL` yet, use **PGlite** (in-process Postgres with the pgvector extension) for local development, and switch to Neon when I give you the URL.
4. When you need a key, ask me for it in your phase report and tell me exactly where to get it. **Never hard-code secrets**; use `.env` files; commit only `.env.example`.
5. Use the **latest stable versions** of all packages. If an API in this spec has changed (Expo, Next.js, Drizzle, Neon driver, Google Gen AI SDK, Gemini model names), check the official docs, use the current API, and tell me what you changed.
6. Write tests as you go (Section 18). A phase is not done until its acceptance checks pass.
7. Commit after each working step with clear messages (`feat(edit): price card re-quote`). Initialise git in Step Zero.
8. If something conflicts with a platform limit (e.g. a native module not available in Expo Go), choose the closest free alternative, note it in `PROGRESS.md`, and tell me.
9. Don't over-build. If a feature takes far longer than planned, build the simplest version that passes acceptance and note the gap.

---

## 1. Product context

**Holiday Tribe** is an Indian travel company that sells personalised international holiday packages (₹80,000 to ₹5,00,000+ per trip). Its AI trip planner is called **Avni**. Today Holiday Tribe's product stops at payment, so after paying, travellers juggle PDFs, emails and WhatsApp messages.

**Promise of this app:** *"Avni planned your trip. Now she travels with you."*

It is a calm, premium **companion** (not a storefront) for the whole post-payment journey: **anticipation** (payment → departure, 3–12 weeks), **the trip** (4–12 days abroad), and **afterglow** (return → next booking).

**Six jobs:**

| Job | What the MVP does |
|---|---|
| Booking edits | Self-serve small edits with a price card the traveller confirms; bigger edits go to a human expert |
| Real-time support | AI-first chat (Avni) with severity triage, a human within 60 seconds for emergencies, SMS fallback offline, SOS |
| Referrals | "Travel Circle" referral cards at happy moments only |
| Repeat transactions | At most one context-aware add-on suggestion a day; next-trip ideas after return |
| Wow features | **Avni Guardian** (fixes disruptions before the traveller notices); Trip Story preview (stretch) |
| Feedback loop | One-tap rating after each service, AI auto-tags, honest Bayesian scores shown at booking time |

Plus a web **Ops Console** for Holiday Tribe's support team.

**Personas (design every screen for them):**
- **Priya (primary):** 38, Delhi, the family planner. Bali trip with husband, 2 kids and her parents (father is vegetarian). Nervous first international family trip. She is the family's "help desk" on WhatsApp today. Uses English and Hinglish.
- **Arjun and Meera:** 29 and 27, Bengaluru, anniversary trip to Thailand. Want spontaneity and nice add-ons. Prefer chat and self-serve.

**Non-negotiable principles:**
1. **Trust before revenue.** No upsell inside support screens. No fake urgency. Prices are always final and include taxes.
2. **Offline-first.** Every trip fact (vouchers, addresses, phone numbers, emergency info) shows with zero network.
3. **Help is one tap away** on every screen.
4. **The AI never invents booking facts.** Every booking fact comes from a tool call to the backend.
5. **Emergencies skip the AI.** Safety keywords go straight to a human (rules first, LLM second).
6. **Honest reviews.** Never hide negative reviews; never reward positive ones.
7. **Built for Indian outbound travellers:** visas, forex, veg/Jain food, elderly parents, big family groups, Hinglish and Hindi.

---

## 2. MVP scope

**Mobile app (iOS + Android, Expo):** phone OTP login (test OTP / demo personas); trip pre-loaded with no manual entry; post-payment Welcome from Avni; onboarding (food, who's travelling, pace); Trip Home in 3 phase variants (pre-trip, in-trip, post-trip); readiness checklist; visa tracker; Plan timeline; booking detail with voucher and local-script address; documents wallet; destination kit (forex, tipping, plugs, emergency numbers, Indian embassy, phrases, veg/Jain/Indian food finder); offline trip pack; Avni chat (English, Hindi, Hinglish) with tools and streaming; severity triage and human handover; offline SMS fallback; SOS that works logged-out and offline; self-serve edits with Price Card; agent-led edit requests; Guardian alerts; per-service feedback; Travel Circle referrals; one add-on suggestion a day; next-trip ideas; Trip Story preview (stretch); push notifications; English + Hindi UI; Demo Mode.

**Web app (Next.js):** REST/streaming API for the mobile app; Ops Console (ticket queue by severity with SEV1 60-second countdown, ticket view, SMS log, edit quotes, Guardian simulator, visa control, reviews and supplier scores, KPI dashboard, demo clock); public referral landing page `/r/[code]`; cron endpoints.

**Out of scope:** real integration with Holiday Tribe's booking system or suppliers (use seed data + mocks); real payments (mock or Razorpay test mode only); the pre-payment planner; voice chat; parents mode; photobook; loyalty tiers; app store publishing.

---

## 3. Glossary (use these names in code)

`trip` (one booked holiday) · `trip_member` (person on the trip: `lead` can edit, `co_traveller` views) · `booking` (one component: `flight`, `hotel`, `transfer`, `activity`, `insurance`, `visa`) · `phase` (`pre_trip`, `in_trip`, `post_trip`) · `ticket` (support case with `severity` `SEV1`–`SEV4`) · `edit` (requested change, `self_serve` or `agent_led`) · `guardian_event` · `feedback` (rating on one booking) · `trip pack` (everything needed offline) · `Travel Circle` (referral programme) · `Avni` (AI persona).

---

## 4. Tech stack (free tools only)

### 4.1 Stack

| Layer | Tool |
|---|---|
| Monorepo | pnpm workspaces + Turborepo; TypeScript strict; ESLint + Prettier |
| Mobile | React Native + **Expo** (latest stable SDK), **expo-router**, TypeScript |
| Mobile libs | react-native-reanimated, react-native-gesture-handler, expo-image, @expo/vector-icons, TanStack Query, Zustand, i18next + react-i18next + expo-localization, expo-notifications, expo-location, expo-sms, expo-linking, expo-haptics, expo-image-picker, expo-file-system, **expo-sqlite**, @react-native-community/netinfo, Fuse.js (offline FAQ search), date-fns + date-fns-tz, zod |
| Web app (API + Ops Console) | **Next.js** (App Router, Node runtime for API routes) + Tailwind CSS + **shadcn/ui** + Recharts; deploy on **Vercel** free (Hobby) |
| Database | **Neon** serverless Postgres (free tier) with the **pgvector** extension; driver `@neondatabase/serverless`; ORM **Drizzle** (`drizzle-orm` + `drizzle-kit` migrations). Use Neon **branches**: `main` for demo, `dev` for development. Local fallback before Neon URL: **PGlite** (`@electric-sql/pglite` with the vector extension) behind the same Drizzle schema |
| Auth | Custom, simple and free: phone + OTP for travellers (OTP via SMS adapter; mock OTP `123456` in demo), email + password (bcrypt) for ops; sessions as signed JWTs with `jose` (access 1 day + refresh 30 days stored in expo-secure-store). Role claims: `traveller`, `ops`, `admin` |
| LLM | **Google Gemini** via the official `@google/genai` SDK: a fast model for triage/tagging/classification and a smarter model for chat with function calling. Model names come from env vars (Section 4.3) |
| Embeddings | Gemini embedding model (env var), `outputDimensionality: 768`, stored in pgvector `vector(768)` |
| "Realtime" | No paid realtime service. Use **short polling** with TanStack Query (`refetchInterval`: 2 s for open tickets/active chats/SEV1 queue, 15 s otherwise) plus **streaming HTTP (Server-Sent Events / ReadableStream)** for Avni replies. Optional adapter for Pusher Channels free tier later |
| File storage | Adapter: **Vercel Blob** (free Hobby quota) or **Cloudinary** free; mock = small files stored in a Neon `bytea` table and served by an API route; seed vouchers as static files in `apps/web/public/seed-vouchers/` |
| Scheduled jobs | Next.js route `/api/cron/*` protected by `CRON_SECRET`; triggered by **cron-job.org** (free, every 5 min) or Vercel Cron (Hobby: daily); plus an in-app "run now" button in Ops for demos |
| Push | Expo push service via `expo-server-sdk` (free) |
| Flight status | AviationStack free tier behind adapter; **mock by default** |
| Weather | **Open-Meteo** (free, no key): real by default |
| Maps | Deep links to Google/Apple Maps (`https://www.google.com/maps/search/?api=1&query=lat,lng`); no paid map SDK |
| SMS | Twilio trial behind adapter; **mock by default** |
| Payments | Razorpay **test mode** behind adapter; **mock payment sheet by default** |
| Analytics / errors | PostHog free + Sentry free (optional; console logger in mock mode); always mirror key events to an `analytics_events` table |
| Tests | Vitest (shared + web), Jest + React Native Testing Library (mobile), **Maestro** (mobile e2e), **Playwright** (Ops e2e) |

### 4.2 Repository structure

```
holidaytribe-intrip/
├─ BUILD_SPEC.md  CLAUDE.md  PROGRESS.md  README.md  DEMO.md
├─ package.json  pnpm-workspace.yaml  turbo.json
├─ apps/
│  ├─ mobile/                # Expo app
│  │  ├─ app/                # expo-router routes (Section 8.1)
│  │  ├─ src/{components,features,offline,lib,stores,theme}
│  │  ├─ locales/{en,hi}.json
│  │  ├─ assets/sos-fallback.json
│  │  └─ maestro/
│  └─ web/                   # Next.js: API + Ops Console + /r/[code]
│     ├─ app/api/...         # route handlers (Section 4.5)
│     ├─ app/(ops)/...       # console pages (Section 16)
│     ├─ app/r/[code]/       # referral landing
│     └─ lib/{auth,ai,adapters,services}
├─ packages/
│  ├─ shared/                # pure TS: types, zod schemas, phase, editRules, triage, scoring, nudgeRules, guardianRules, money, time
│  └─ db/                    # Drizzle schema, migrations, seed scripts, PGlite/Neon client factory
└─ .github/ (optional CI: typecheck + tests)
```

Put **pure business logic** in `packages/shared` (no platform imports) so the app, the API and the Ops Console all use the same tested code.

### 4.3 Environment variables (create `.env.example` files with comments)

**`apps/web/.env.example`**
```
DATABASE_URL=                      # Neon pooled connection string (leave empty to use PGlite locally)
DATABASE_URL_UNPOOLED=             # Neon direct connection, for migrations
JWT_SECRET=                        # any long random string
CRON_SECRET=                       # any long random string
GEMINI_API_KEY=
GEMINI_MODEL_FAST=                 # latest stable Flash-Lite-class model from Google's docs
GEMINI_MODEL_SMART=                # latest stable Flash/Pro-class model with function calling
GEMINI_EMBED_MODEL=                # latest stable Gemini embedding model
MOCK_LLM=true
AVIATIONSTACK_API_KEY=
MOCK_FLIGHTS=true
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
MOCK_SMS=true
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
MOCK_PAYMENTS=true
MOCK_SUPPLIERS=true
BLOB_READ_WRITE_TOKEN=             # Vercel Blob (optional)
MOCK_STORAGE=true
EXPO_ACCESS_TOKEN=                 # optional, for push
OPS_ALERT_WEBHOOK_URL=             # optional Slack/Discord webhook for SEV1 paging
NEXT_PUBLIC_POSTHOG_KEY=
SENTRY_DSN=
DEMO_MODE=true
```

**`apps/mobile/.env.example`**
```
EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:3000   # Next.js dev server; Vercel URL later
EXPO_PUBLIC_SUPPORT_SMS_NUMBER=+10000000000
EXPO_PUBLIC_SUPPORT_CALL_NUMBER=+910000000000
EXPO_PUBLIC_POSTHOG_KEY=
EXPO_PUBLIC_DEMO_MODE=true
```

Gemini model names: before writing the AI layer, check Google's current Gemini API model list and fill the three `GEMINI_*MODEL*` defaults with the latest stable models (fast/cheap, smart with function calling, embeddings). Tell me which you chose.

### 4.4 Adapter pattern (mandatory)

Every outside service sits behind an interface in `apps/web/lib/adapters/` with `real` and `mock` implementations chosen by env flag (and automatically mock if the key is missing).

```ts
interface LLMAdapter      { chatStream(req: ChatRequest): AsyncIterable<ChatChunk>;   // text deltas + function calls
                            classify<T>(prompt: string, schema: ZodSchema<T>): Promise<T>;  // JSON mode
                            embed(texts: string[]): Promise<number[][]> }
interface FlightAdapter   { getStatus(flightNo: string, date: string): Promise<FlightStatus> }
interface WeatherAdapter  { getDaily(lat: number, lng: number, date: string): Promise<DailyWeather> } // Open-Meteo real by default
interface SmsAdapter      { send(to: string, body: string): Promise<{ id: string }>; parseInbound(req: Request): Promise<InboundSms> }
interface PaymentAdapter  { createOrder(amountPaise: number, ref: string): Promise<Order>; verify(p: unknown): Promise<boolean>; refund(paymentId: string, amountPaise: number): Promise<Refund> }
interface SupplierAdapter { quote(c: EditRequest): Promise<Quote>; apply(c: EditRequest): Promise<SupplierResult>; notify(bookingId: string, msg: string): Promise<void>; driverStatus(bookingId: string): Promise<DriverStatus> }
interface StorageAdapter  { put(path: string, data: Blob | Buffer, contentType: string): Promise<string>; signedUrl(path: string, ttlSec: number): Promise<string> }
interface PushAdapter     { send(profileId: string, title: string, body: string, data?: object): Promise<void> }
```

**Mock requirements:**
- **Mock LLM** must be good enough to demo: run the triage rules (Section 10.2); detect intents with keyword patterns in English/Hinglish/Hindi (voucher, pickup, driver, food, weather, change/extra night, refund, forex, emergency, human); call the **same tools** the real agent would; reply with warm, templated Avni sentences filled with tool results; stream word by word. Mock `embed` = deterministic hash-based vectors (so search code paths run).
- **Mock flights:** read from `mock_flight_status` (changed by the Ops Guardian simulator).
- **Mock SMS:** write to `sms_log`; Ops shows them; a form simulates inbound SMS.
- **Mock payments:** in-app sheet with "Pay (test)" / "Fail (test)".
- **Mock suppliers:** quotes from `supplier_price_rules`; `apply` succeeds after 2 s, fails if `bookings.mock_fail = true`.
- **Mock storage:** `file_blobs` table (bytea) + `/api/files/[id]` route.
- **Mock push:** log to console + `notifications_log` table + in-app inbox.

### 4.5 API routes (Next.js route handlers, all JSON validated with zod, all traveller routes check JWT + trip membership in code)

```
POST /api/auth/otp/request        POST /api/auth/otp/verify       POST /api/auth/refresh
POST /api/auth/ops/login          POST /api/auth/demo-login (DEMO_MODE only: persona)
GET  /api/me                      PATCH /api/me (profile, language, push token, emergency contact)
GET  /api/trips                   GET /api/trips/:id               GET /api/trips/:id/pack (trip pack, versioned)
GET  /api/trips/:id/timeline      GET /api/trips/:id/kit           GET /api/trips/:id/documents   POST documents (upload)
POST /api/trips/:id/members (invite co-traveller)
POST /api/avni/chat  (streaming)  GET /api/trips/:id/messages?since=
POST /api/tickets                 GET /api/tickets/:id             POST /api/tickets/:id/messages
POST /api/sms/inbound (webhook)
POST /api/edits/evaluate          POST /api/edits/quote            POST /api/edits/:id/requote
POST /api/edits/:id/pay           POST /api/edits/:id/confirm      GET /api/edits/:id
POST /api/feedback                GET /api/trips/:id/feedback-prompts
GET  /api/trips/:id/nudges        POST /api/nudges/:id/dismiss     POST /api/nudges/:id/act
GET  /api/referrals/me            POST /api/referrals/share        POST /api/r/:code (landing sign-up)
GET  /api/notifications           POST /api/heartbeat (last seen online + location if consented)
GET  /api/cron/guardian           GET /api/cron/feedback-scheduler   GET /api/cron/sla   GET /api/cron/scoring  (CRON_SECRET)
Ops (role ops/admin): /api/ops/queue, /api/ops/tickets/:id/(claim|reply|resolve|escalate|sms|credit),
  /api/ops/trips/:id/(visa|demo-clock|guardian-simulate|reset), /api/ops/edits/:id/quote,
  /api/ops/reviews, /api/ops/kpis, /api/ops/sms/simulate
```

Use the Neon **pooled** URL with `@neondatabase/serverless` (HTTP or WebSocket driver as Drizzle docs recommend) in route handlers; run migrations with the unpooled URL.

---

## 5. Seed data (realistic; this is what the demo shows)

Write `packages/db/seed.ts` (idempotent, `pnpm db:seed`). **Store trip dates relative to "today"** so the demo always works.

**Trip 1: `HT-BALI-2412` "Bali Family Holiday" (main demo)**
- Lead: **Priya Sharma**, +919810000001. Members: Priya (lead, adult), Rohit Sharma (adult), Aarav (child, 9), Anaya (child, 6), Ramesh Sharma (senior, vegetarian), Sunita Sharma (senior). Only Priya and Rohit have accounts.
- 7 nights, starting today + 14 days. Timezone `Asia/Makassar` (UTC+8). Trip expert "Nikita Rao". Visa: Indonesia e-VOA, status `submitted`.
- Bookings: (1) Flight 6E 1603 DEL→DPS overnight, lands ~01:40 local *(mock data)*; (2) Transfer airport → Ubud villa, driver "Made Wirawan", white Toyota Innova, plate "DK 1234 AB", linked to flight 1; (3) Hotel: Ubud private pool villa, 3 nights, breakfast; (4) Activity: Monkey Forest + Tegallalang rice terraces (day 2), elder-friendly; (5) Activity: Kecak fire dance, Uluwatu (day 3 evening); (6) Transfer Ubud → Seminyak (day 4); (7) Hotel: Seminyak beach resort, 4 nights, breakfast; (8) Activity: Nusa Penida day trip (day 5), not elder-friendly; (9) Activity: Waterbom Bali (day 6), kids_ok; (10) Transfer hotel → airport (day 8); (11) Flight 6E 1604 DPS→DEL; (12) Travel insurance.
- Addresses in English **and** Indonesian; vouchers as simple generated PDF/PNG files.
- Destination kit (Indonesia/Bali): IDR cash and tipping tips, card acceptance, plug type C/F 230V, emergency 112, police 110, ambulance 118, Indian consulate contact (flag "verify before launch"), 10 phrases with transliteration, 8 veg/Indian restaurants each in Ubud and Seminyak, **clearly flagged as sample data**.
- Add-on catalog (Bali, 8): Balinese spa, cooking class (elder_friendly, rain_ok), beach candlelight dinner (romantic), snorkelling, private car upgrade (elder_friendly), extra night, eSIM 10GB (₹899), ATV ride.
- Supplier items with reviews: a **new villa with only 2 reviews (5★, 5★)** and an established villa with 150 reviews averaging 4.6, plus 6 more items with mixed reviews, including some negative tags.

**Trip 2: `HT-THAI-2501` "Thailand Anniversary Escape"** (Arjun + Meera): Bangkok + Phuket, 6 nights, occasion `anniversary`, starts today.
**Trip 3: `HT-DXB-2411` "Dubai Family Break"**: completed last month (to demo post-trip).
**Ops users:** `ops1@demo.holidaytribe` (Rahul, ops agent) and `admin@demo.holidaytribe`, demo passwords documented in README.
**Analytics seed:** `pnpm db:seed:analytics` creates ~120 past trips with tickets, feedback, edits and referrals for the KPI dashboard, labelled "Demo data".
**Knowledge base seed:** sample Holiday Tribe policies (cancellation, changes, refunds, baggage, insurance claims; flagged "sample policy"), the kit, and FAQs, chunked and embedded (mock embeddings until a Gemini key exists; a `pnpm kb:reembed` script re-embeds with Gemini later).

---

## 6. Database schema (Drizzle; uuid PKs; `created_at`/`updated_at` everywhere; money in integer paise; timestamps in UTC)

```text
profiles(id, full_name, phone unique, email unique null, password_hash null, role 'traveller'|'ops'|'admin',
  preferred_language 'en'|'hi', food_pref 'veg'|'jain'|'non_veg'|'eggetarian'|'halal', pace 'relaxed'|'balanced'|'packed',
  emergency_contact_name, emergency_contact_phone, expo_push_token, referral_code unique, travel_credit_paise int default 0,
  last_seen_at, last_lat, last_lng, location_consent bool)
otp_codes(phone, code_hash, expires_at, attempts)
trips(id, code unique, title, destination_country, destination_cities text[], start_date, end_date, lead_traveller_id,
  trip_expert_name, trip_expert_phone, trip_expert_photo_url, total_price_paise, timezone, status 'booked'|'in_progress'|'completed'|'cancelled',
  visa_status 'not_started'|'documents_pending'|'submitted'|'approved'|'rejected'|'not_required', visa_updated_at,
  offline_pack_version int, occasion 'anniversary'|'birthday'|'honeymoon'|null, has_kids, has_elders, budget_band 'value'|'mid'|'premium')
trip_members(id, trip_id, profile_id null, name, phone, relation, age_group 'adult'|'child'|'senior', role 'lead'|'co_traveller', joined_at)
bookings(id, trip_id, type, title, supplier_name, supplier_phone, status 'confirmed'|'pending'|'changed'|'cancelled',
  start_at, end_at, day_index, location_name, address_en, address_local, lat, lng, details jsonb, voucher_file_id,
  price_paise, inclusions text[], cancellation_terms, free_cancel_until, supplier_item_id, mock_fail bool default false)
documents(id, trip_id, member_id, kind 'passport'|'visa'|'ticket'|'insurance'|'voucher'|'other', title, file_id, expires_on)
file_blobs(id, content_type, bytes bytea, size)            -- mock storage
tickets(id, trip_id, opened_by, severity 'SEV1'..'SEV4', topic, status 'open'|'ai_handling'|'waiting_human'|'human_active'|'resolved',
  channel 'app'|'sms'|'sos'|'guardian'|'feedback', ai_summary, assigned_to, first_human_reply_at, resolved_at, sla_due_at,
  sla_breached bool, last_known_lat, last_known_lng, source_feedback_id null)
messages(id, trip_id, ticket_id null, sender 'traveller'|'avni'|'ops'|'system', sender_profile_id, body, ui_cards jsonb,
  tool_calls jsonb, delivered_via 'app'|'sms', client_message_id unique)
edits(id, trip_id, booking_id, requested_by, kind, mode 'self_serve'|'agent_led', payload jsonb, old_price_paise, new_price_paise,
  diff_paise, status 'draft'|'quoted'|'awaiting_payment'|'paid'|'pending_supplier'|'confirmed'|'rejected'|'expired'|'failed'|'refunded',
  quote_expires_at, payment_ref, reason)
guardian_events(id, trip_id, booking_id, kind 'flight_delayed'|'flight_cancelled'|'driver_late'|'rain_forecast'|'checkin_unconfirmed',
  detected_at, data jsonb, action_taken, action_status 'auto_done'|'needs_traveller'|'escalated'|'none', traveller_message, ticket_id, seen_at)
feedback(id, trip_id, booking_id, supplier_item_id, member_id, stage 'quick'|'full'|'trip', rating 1..5, tags text[], comment,
  sentiment 'pos'|'neu'|'neg', ai_tags text[], ai_summary)
supplier_items(id, name, type, destination_city, price_band, expert_inspection_score numeric null, review_count, rating_sum,
  weighted_n numeric, weighted_sum numeric, bayes_score numeric, top_tags jsonb, is_new bool)
referrals(id, referrer_id, code, invitee_phone, status 'shared'|'signed_up'|'booked'|'rewarded', trigger_moment, reward_paise)
nudges(id, trip_id, profile_id, kind 'referral'|'addon'|'feedback'|'next_trip', payload jsonb, phase, shown_at, dismissed_at, acted_at)
addon_catalog(id, destination_city, title, description, price_paise_per_person, duration_minutes, tags text[], pickup_included, image_url, available_slots jsonb)
destination_kit(id, country, city, section 'forex'|'tipping'|'plugs'|'emergency'|'embassy'|'phrases'|'food'|'etiquette'|'connectivity', content jsonb, is_sample bool)
kb_chunks(id, source 'policy'|'destination'|'trip'|'faq', trip_id null, content, embedding vector(768))  + HNSW index (cosine)
sms_log(id, direction 'in'|'out', phone, body, ticket_id)
notifications_log(id, profile_id, title, body, data jsonb, read_at)
mock_flight_status(id, flight_no, date, status 'scheduled'|'delayed'|'cancelled'|'landed', delay_minutes, gate, terminal)
supplier_price_rules(id, booking_id, kind, price_paise, available bool)
demo_clock(trip_id pk, simulated_now)
analytics_events(id, profile_id, trip_id, name, props jsonb)
```

Enable pgvector with `CREATE EXTENSION IF NOT EXISTS vector;` in the first migration (works on Neon and PGlite). Write a SQL helper `match_kb(query vector, trip uuid, k int)` or the Drizzle equivalent (filter trip-specific + global chunks).

**Access control (no Postgres RLS needed; enforce in the API):** a traveller may only access trips where they are a `trip_member`; only the `lead` can create edits; ops/admin can access everything. Write a `requireTripMember(tripId, role?)` helper and **tests proving a traveller cannot read another trip**.

---

## 7. Design system

Brand kit comes later; use these tokens now (`apps/mobile/src/theme/tokens.ts`, mirrored in the web Tailwind config).

```ts
export const colors = {
  bg: '#FAF7F2', surface: '#FFFFFF', ink: '#1B2A3A', inkMuted: '#5B6B7B',
  primary: '#123C5A', primaryText: '#FFFFFF',
  avni: '#E8735A', avniSoft: '#FCE9E3',
  success: '#2E8B57', successSoft: '#E5F4EA', warning: '#C98A0B', warningSoft: '#FBF1DC',
  danger: '#C0392B', dangerSoft: '#FBE7E5', border: '#E8E2D9', offline: '#6B7A8A',
};
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 };
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const type = { display: 28, title: 22, heading: 18, body: 17 /* minimum, readable for parents */, label: 15, caption: 13, number: 20 };
```

**Component kit (build first):** Screen, Card, StatusChip (confirmed / pending / action needed / saved offline), PrimaryButton, SecondaryButton, IconButton, HelpFab, OfflineBanner, SectionHeader, TimelineItem, PriceCard, FaceRating, TagPicker, AvniBubble, UserBubble, QuickChips, GuardianAlert (full-screen modal), SuggestionCard, ReferralCard, ChecklistRing, EmptyState, Skeleton, Toast, LongPressButton (for SOS).

**Rules:** one primary action per screen; status chip first on every booking (green confirmed, amber pending/changed, red action needed); "Saved offline" badge on cached items; no pop-up promotions (suggestions are feed cards); touch targets ≥ 44pt; AA contrast; accessibility labels on all icons; support font scaling. **Copy:** warm, short, specific ("Your driver Made is 12 minutes away."), never "Oops!". All copy in `locales/en.json` and `locales/hi.json`.

---

## 8. Mobile app

### 8.1 Routes (expo-router)

```
_layout.tsx (providers: query, i18n, theme, auth, offline sync, notifications, demo clock)
index.tsx (redirect)   sos.tsx (NO login needed, works offline)
(auth)/login.tsx  (auth)/verify.tsx
welcome.tsx  onboarding/profile.tsx  onboarding/circle.tsx  onboarding/permissions.tsx
(tabs)/_layout.tsx  → tabs: Trip | Plan | Avni | Memories  + HelpFab on every screen
(tabs)/trip.tsx  (tabs)/plan/index.tsx  (tabs)/plan/[bookingId].tsx  (tabs)/avni.tsx  (tabs)/memories.tsx
help/index.tsx  help/ticket/[id].tsx
edit/[bookingId].tsx  edit/price/[editId].tsx  edit/status/[editId].tsx
kit/index.tsx  kit/[section].tsx  documents.tsx  visa.tsx  feedback/[bookingId].tsx
circle/index.tsx  story.tsx  inbox.tsx  settings.tsx
```

Every screen has loading (skeleton), empty, error (retry + offline explanation) and offline states.

### 8.2 Screens

- **Welcome (first open):** Avni avatar + "Priya, your Bali holiday is booked. I'll be with you the whole way."; trip expert card (photo, name, call/WhatsApp); countdown; "Your next 3 steps" (upload passports, track visa, download offline pack); one button "Let's get ready". No promotions.
- **Onboarding profile** (chat-style, 3 taps max): food (Veg/Jain/Non-veg/Eggetarian/Halal), who's travelling (Kids/Elders/Couple/Friends, pre-filled), pace (Relaxed/Balanced/Packed). **Circle:** invite co-travellers by phone (view-only). **Permissions:** notifications ("so we can warn you if your flight changes") and location (only during the trip; optional).
- **Trip Home, pre-trip:** greeting, destination, countdown, destination weather; readiness ring + checklist (visa, passports uploaded, forex plan → kit, insurance, packing list, offline pack status); "Ask Avni" bar; upcoming flight card; referral card **only** right after visa approval.
- **Trip Home, in-trip (most important screen):** greeting + local time + IST + weather; **Today card** (next item, time, place, pickup, driver name/photo/vehicle/plate, "Call driver", "Show address to driver" = full-screen local-script address); **Guardian strip** ("All good: flight on time" green, or latest event amber → details); next 2 bookings; at most **one** suggestion card (never with an open SEV1/SEV2 ticket); offline badge.
- **Trip Home, post-trip:** "Welcome home" + stats; rate the trip (3 taps); Trip Story card (stretch); Travel Circle card; next-trip ideas.
- **Plan:** grouped by day ("Day 2 · Tue 24 Dec · Ubud"); TimelineItem with time, type icon, title, status chip, offline badge; Guardian actions inline ("Pickup moved to 04:10 by Avni Guardian"); pull to refresh.
- **Booking detail:** status; key facts (trip-local time, IST smaller); voucher viewer (cached); address EN + local with "Show to driver"; contact buttons; maps deep link; inclusions; cancellation terms; buttons: "Change this" (lead only, if allowed), "Rate this" (after it ends), "Get help with this".
- **Avni chat:** streaming messages; tool activity chips ("Checking your pickup…"); quick chips: "Today's plan", "Where's my driver?", "Veg food near me", "Change pickup time", "Weather tomorrow", "Talk to a person"; reply language matches the traveller; UI cards: `booking_card`, `price_card`, `escalation_card`, `list_card`, `checklist_card`, `confirm_card`; persistent "Talk to a person" in the header. **Offline:** banner "You're offline. I can still answer from your saved trip."; answers from the offline FAQ engine; anything needing a human shows "Send by SMS".
- **Help sheet:** big buttons: "I'm stuck / driver didn't come", "Flight problem", "Hotel problem", "Medical or safety", "Lost passport or money", "Change my plan", "Something else"; "Talk to a person now"; SOS (long-press 1.5 s with haptic + progress ring). Online → ticket + ticket chat; offline → SMS composer.
- **SOS (`/sos`, logged-out + offline, reads SQLite cache, falls back to bundled `sos-fallback.json`):** tiles: Call local emergency (112), Call Holiday Tribe 24x7, Call my hotel, Nearest hospital, Indian embassy/consulate, My location (lat/lng + copy), **Alert Holiday Tribe** (online → SEV1 ticket with location; offline → pre-filled SMS), Alert my emergency contact (SMS composer).
- **Guardian alert:** calm full-screen modal: title ("Your flight is 2h 10m late"), **What happened / What we did / What you need to do** (often "Nothing. Rest easy."); buttons "Got it", "Talk to a person"; logged to timeline.
- **Destination kit:** sections; food finder filters (Veg, Jain, Indian) by area, "sample data" label, maps deep link; all cached offline.
- **Documents:** by member; view cached; upload passport photo (image picker → storage adapter).
- **Visa tracker:** stepper Documents → Submitted → Under review → Approved; last update + what happens next; on approval: push + celebration card + referral card.
- **Travel Circle:** your code + link (`{WEB_URL}/r/{code}`) via native share; invites with status; credit balance; one-line terms.
- **Inbox:** notifications list (works with mock push).
- **Settings:** language (EN/HI), offline pack status + re-download, location toggle, emergency contact, sign out. **Demo panel** (demo mode only): jump the simulated clock (Day −14, Day −1, Arrival 01:30, Day 3 14:00, Day after return), "force offline" toggle.

### 8.3 Trip phase logic (`packages/shared/phase.ts`, tested)
`pre_trip` before start_date (trip-local), `in_trip` from start_date to end_date + 1 day, `post_trip` after. Uses the trip timezone and `demo_clock.simulated_now` if set (the API returns `now` for the trip so the app never trusts the phone clock in demo mode).

### 8.4 Push notifications (MVP set; quiet hours 22:00–07:00 trip-local except Guardian SEV1/SEV2 and ticket replies)
Visa approved · offline pack ready/outdated · day-before reminder · Guardian event · ops reply · edit confirmed/rejected · feedback ask (max one a day) · referral converted.

---

## 9. Booking edits

**Principles:** small, low-risk changes are self-serve; supplier risk, flights or big money → human expert. The traveller always sees the exact price difference (incl. taxes) and taps to confirm before any charge. Never confirm until the supplier confirms; show "Pending supplier" with a time promise.

**Rules (`packages/shared/editRules.ts`, ≥ 20 unit tests including every boundary):**

| Kind | Mode | Self-serve only if | Price |
|---|---|---|---|
| `traveller_details` | self_serve | No flight ticketed yet (`details.ticketed=false`), else agent_led | Free |
| `meal_preference` | self_serve | Always | Free |
| `pickup_time` | self_serve | New time within ±3 h of current AND request ≥ 6 h before current pickup | Free |
| `add_activity` | self_serve | Catalog item has a free slot | Price × people |
| `room_upgrade` | self_serve | Supplier rule says available | Diff × nights |
| `extra_night` | self_serve | Only on the **last** hotel and return flight unchanged; else agent_led | Nightly rate |
| `cancel_activity` | self_serve | `now < free_cancel_until` | Refund shown |
| `change_hotel`, `change_city_order`, `change_flight`, `add_traveller`, `remove_traveller`, `cancel_trip` | agent_led | Always | Expert quote |
| Any kind while the trip has an open SEV1/SEV2 ticket | agent_led | — | — |
| Any self-serve change with diff > ₹25,000 | agent_led | — | — |
| Requested by a non-lead member | blocked | "Ask Priya (trip lead) to make this change" | — |

`evaluateEdit(trip, booking, kind, payload, now, openTickets, requester) → { mode, reasonCode, reasonText }`.

**Flow:** Booking detail → "Change this" → allowed changes (disabled ones show why) → inputs → `evaluate` → `quote` (supplier adapter; edit `quoted`, expires in 10 min) → **Price Card** (item, old total, new total, **difference in bold**, inclusions, cancellation terms, "Prices include taxes"; buttons "Confirm and pay ₹4,200" / "Keep my plan"; refunds: "Refund ₹3,500 to your original payment method in 5–7 days"; free: "Confirm change") → **re-quote before payment**; if changed, stop and show "The price changed from ₹X to ₹Y" → payment (mock sheet / Razorpay test) → `paid` → supplier `apply` → `pending_supplier` → `confirmed` (update booking, timeline, voucher, push, chat message) or `failed` (auto-refund, apology, SEV3 ticket).
**Agent-led:** edit row + SEV3 "Edit request" ticket → ops sends a quote from the console → traveller gets the Price Card → same payment path.
**Avni** can start edits from chat via `check_edit_rules` + `quote_change` and returns a `price_card` that opens the same screen. **Avni never applies a change; only the traveller's tap does.**

---

## 10. Avni In-Trip agent and support

### 10.1 Severity levels

| Level | Examples | Handling | Target |
|---|---|---|---|
| **SEV1** Safety / stranded | Medical emergency, accident, lost passport, stranded at airport, no transfer at night, hotel denies booking, police, threat to safety | Skip LLM. Instant fixed safety reply + page a human | First human reply ≤ **60 s**; callback ≤ 5 min if offline |
| **SEV2** Trip disrupted | Flight delayed/cancelled, driver 20+ min late, activity cancelled, wrong room | Guardian/Avni act + human queue | Human ≤ 10 min; plan B ≤ 30 min |
| **SEV3** Needs action | Change pickup, meal, refund question, late check-out | Avni self-serve; human if needed | ≤ 2 h |
| **SEV4** Information | Weather, what to wear, restaurant, forex, hours | Avni only | Instant |

### 10.2 Triage (`packages/shared/triage.ts`, runs on server AND on the device for offline SEV1; ≥ 30 tests)
1. **Keyword rules** (case-insensitive, English + Hinglish + Hindi Devanagari + common misspellings). SEV1: `emergency, hospital, ambulance, accident, injured, bleeding, unconscious, heart attack, chest pain, can't breathe, police, robbed, stolen, theft, lost passport, passport lost, kidnap, harass, unsafe, danger, stranded, stuck at airport, no driver, driver not here, driver didn't come, hotel denied, no room, fire, flood, earthquake, help me, sos, madad, bachao, khatra, chot lagi, hospital le jao, passport kho gaya, passport chori, paise chori, phas gaye, fas gaye, driver nahi aaya, koi nahi aaya, मदद, बचाओ, एम्बुलेंस, पासपोर्ट खो गया, चोरी`. SEV2: `delayed, cancelled, late, missed, waiting for driver, gate change, closed, wrong room, overbooked, der ho gayi, cancel ho gaya, late hai`.
2. **Context boosts:** in-trip AND 22:00–06:00 trip-local AND message mentions driver/transfer/airport → raise one level. An open Guardian event on that booking → at least SEV2.
3. **Allowlist:** if the only SEV1 word appears inside a booked activity or place name (e.g. "Fire dance"), don't auto-SEV1; ask the model.
4. **Model classification** (fast model, JSON mode) only if no rule matched: `{ severity, topic, sentiment, language, needs_human }`.
5. **Overrides:** "Talk to a person" or asking for a human twice → at least SEV2 with a human. Two unhelpful Avni turns or negative sentiment twice → escalate one level.
Test cases must include: "bhai driver nahi aaya airport pe, 2 baje hain" (SEV1 at night), "मेरा पासपोर्ट खो गया" (SEV1), "kal ka mausam kaisa hai?" (SEV4), "the Kecak fire dance was amazing" (NOT SEV1), "flight late hai kya?" (SEV2/SEV4 depending on status).

### 10.3 Avni system prompt (`apps/web/lib/ai/prompts/avni.ts`, use as written, fill variables)

```text
You are Avni, Holiday Tribe's travel companion. You planned this trip with the traveller, and now you
travel with them. You are warm, calm, brief and practical, like a trusted friend who is also an expert
travel manager. You are talking to {{traveller_name}}, the {{member_role}} of the trip "{{trip_title}}".

CURRENT CONTEXT
- Trip phase: {{phase}} | Local time: {{local_time}} ({{timezone}}) | India time: {{ist_time}}
- Today's plan: {{today_summary}}
- Travellers: {{members_summary}} | Food: {{food_pref}} | Pace: {{pace}} | Kids: {{has_kids}} | Elders: {{has_elders}}
- Open support tickets: {{open_tickets_summary}}
- Recent Guardian events: {{guardian_summary}}
- Traveller connectivity: {{connectivity}}

LANGUAGE
- Reply in the language and script the traveller used (English, Hindi in Devanagari, or Hinglish in Latin
  script). Short sentences. Use the traveller's name occasionally, not every message.

HARD RULES
1. Never state a booking fact (time, address, price, driver, confirmation, policy) unless it came from a
   function result in this conversation. If a function fails, say you are checking with the team and escalate.
2. Never invent prices. Prices only come from quote_change or list_addons.
3. Never apply a change yourself. For changes: check_edit_rules, then quote_change, then return the price
   card for the traveller to confirm.
4. Never give medical, legal or visa decisions. For health or safety: give the local emergency number from
   the destination kit, say help is coming, and call escalate_to_human with severity SEV1.
5. Never suggest add-ons, upgrades or referrals while a support issue is open or the traveller is upset.
6. If the traveller asks for a person, call escalate_to_human immediately, with no questions first.
7. If you are not confident, say so and offer a person. Honest beats fast.
8. Keep replies under 80 words unless asked for detail. Use short lists for options.
9. Respect the traveller's food preference in every food suggestion. Say "sample listing" when the data is
   marked as sample.
10. Prefer actions over explanations, but only claim an action is done after a function confirms it.

STYLE EXAMPLES
- "Your driver Made will be at Arrival Gate 2 at 01:40 with a 'Sharma Family' sign. White Innova, DK 1234 AB."
- "Rain is likely tomorrow afternoon in Seminyak. Want me to check if Waterbom can move to Friday? No change fee."
- "I'm connecting you to Rahul from our team now. He'll reply in under a minute. You don't need to repeat anything."
```

### 10.4 Agent functions (Gemini function declarations; the mock LLM calls the same functions)

| Function | Input | Output |
|---|---|---|
| `get_trip_context` | `{}` | phase, today's items, members, profile flags, open tickets, Guardian events |
| `get_booking_details` | `{ booking_id?, type?, day_index? }` | booking(s) with details, voucher URL, addresses (fuzzy match if no id) |
| `search_destination_info` | `{ query, section?, near_booking_id? }` | kit items + top knowledge-base chunks (pgvector), with `is_sample` |
| `get_weather` | `{ date, city }` | Open-Meteo daily forecast |
| `get_flight_status` | `{ booking_id }` | status, delay, gate, terminal |
| `get_driver_status` | `{ booking_id }` | driver, ETA, checked_in |
| `triage_issue` | `{ text }` | severity, topic, sentiment, needs_human |
| `escalate_to_human` | `{ severity, topic, summary, booking_id? }` | ticket id, expected wait |
| `check_edit_rules` | `{ booking_id, kind, payload }` | mode, reason |
| `quote_change` | `{ booking_id, kind, payload }` | edit id, old/new/diff, terms, expires_at → `price_card` UI card |
| `list_addons` | `{ city, date, tags? }` | items with price and slots (only if suggestion rules allow) |
| `get_referral_link` | `{}` | code, url, reward text (only after happy moments) |
| `create_feedback_prompt` | `{ booking_id }` | feedback UI card |

**Agent loop (`POST /api/avni/chat`, streaming):**
1. Verify JWT + trip membership; load trip context (with demo clock).
2. Run triage. **SEV1 → create/update ticket, page ops, return the fixed SEV1 reply** (safety steps, local emergency number from kit, "Rahul is joining now") **without calling the smart model**; stream it.
3. Otherwise call the smart Gemini model with system instruction + last 20 messages + function declarations; execute function calls server-side (max 6 rounds per turn); stream text deltas and UI cards to the app (NDJSON or SSE events: `{type:'text'|'tool'|'card'|'done', ...}`).
4. Save messages (with tool calls and cards).
5. If a human is active on the ticket, Avni stays silent unless the human hands back.
6. 20 s total timeout; on LLM error → one-line apology + "Talk to a person" + log.
7. Log token usage per turn to `analytics_events` (`llm_tokens`).
8. Gemini safety settings: keep defaults but make sure medical/emergency words don't get the message blocked; on a blocked response, fall back to the SEV1/escalation path.

### 10.5 Human handover and paging
`escalate_to_human` → ticket `waiting_human`, `ai_summary` (2–3 lines: who, what, where, what Avni tried), `sla_due_at` (SEV1 +60 s, SEV2 +10 min, SEV3 +2 h). SEV1: Ops Console sound + red banner + countdown; optional webhook; `/api/cron/sla` (and the console's own poll) marks breaches and re-pages. In the app an `escalation_card` shows the agent's name/photo when they join; ops messages appear in the same chat labelled "Holiday Tribe team".

### 10.6 Offline support
- **Offline FAQ engine (device):** the trip pack includes ~50 generated Q&A pairs from bookings + kit ("What time is my pickup tomorrow?", "Hotel address", "Emergency number", "Veg food in Ubud?"), searched with Fuse.js; answers marked "Answered from your saved trip".
- **Offline help → SMS** via `expo-sms` to `EXPO_PUBLIC_SUPPORT_SMS_NUMBER`, body: `HT {trip_code} | {issue_type} | {severity} | Loc {lat},{lng} | {short text} | Ph {phone}`. If SMS isn't available, show the text with copy + call buttons.
- **Outbox:** messages/feedback typed offline queue in SQLite with `client_message_id`, sent on reconnect, de-duplicated by the server.
- **Inbound SMS** (`/api/sms/inbound`): parse the format (tolerate free text), find the trip by code or phone, create/append ticket (channel `sms`), severity from message or triage. Ops replies to SMS tickets go out via the SMS adapter.

### 10.7 Knowledge base (RAG)
`kb_chunks` from policies, kit, trip summary and FAQs; ~500-character chunks with 50 overlap; Gemini embeddings (768 dims) in pgvector with an HNSW cosine index; top-6 retrieval filtered to global + this trip.

---

## 11. Avni Guardian (signature feature)

**Promise:** "We fix it before you notice." Holiday Tribe owns the whole package, so Guardian can act across flights, transfers and hotels.

**Watches (MVP):** flights in the next 48 h (every 5–15 min via `/api/cron/guardian`; with AviationStack's free quota only call for flights within 6 h; mock otherwise) · transfer driver check-in 15 min before pickup (mock supplier) · weather at 18:00 trip-local for tomorrow's outdoor activities (Open-Meteo, rain probability ≥ 70%).

**Rules (`packages/shared/guardianRules.ts`, tested):**

| Trigger | Condition | Action | Auto? | Message to traveller |
|---|---|---|---|---|
| `flight_delayed` (arrival) | Delay ≥ 45 min + linked arrival transfer | Re-time pickup to new arrival + 30 min; notify driver + hotel; log | **Auto** (free, reversible) | "Your flight is {delay} late. I've moved your pickup to {time} and told {hotel}. Nothing to do." |
| `flight_delayed` (departure) | Delay ≥ 45 min | Re-time hotel→airport transfer keeping a 3 h buffer | Auto | similar |
| `flight_cancelled` | Any | SEV2 ticket for ops, push, "Our team is rebooking you; options in 20 min. A room near the airport is being held." | Human | as written |
| `driver_late` | No check-in 15 min before pickup OR ETA > pickup + 15 min | SEV2 (SEV1 if 22:00–06:00 local at airport); plan B: "If not here by {time}, take an official taxi; we'll refund the fare." | Escalate | as written |
| `rain_forecast` | ≥ 70% rain on an outdoor activity tomorrow | Offer a swap (rain_ok add-on or another day) as `confirm_card` | Ask traveller | "Rain likely tomorrow afternoon. Swap your beach day with your spa slot? No change fee." |
| Data disagreement (real mode) | Two sources disagree | Don't act; SEV3 for ops to confirm | No | — |
| Traveller already fixed it | Says "took a taxi"/"found the driver" | Cancel pending actions; SEV3 refund check | — | "Glad you're on your way. Send a photo of the receipt and we'll refund the taxi." |

**Trust rules:** auto-act only on free, reversible changes; anything costing money asks first; never say "done" until the adapter confirms; every action shows on the timeline as "by Avni Guardian".
**Delivery:** push + in-app GuardianAlert + timeline + `guardian_events`; if the traveller's last heartbeat is > 10 min old during the trip, also send the summary by SMS.
**Ops Guardian simulator (per trip):** "Delay arrival flight by 130 min", "Cancel return flight", "Driver not checked in", "Rain tomorrow", "Run Guardian now", "Reset".
**Metric:** % of disruptions handled before the traveller contacted support (no traveller ticket within 30 min of detection).

---

## 12. Feedback and reviews loop

**When to ask** (`/api/cron/feedback-scheduler`; max one ask per day per traveller; skip during an open ticket and ask after it's resolved): arrival transfer → 30 min after hotel check-in (quick) · hotel → morning after night 1 "All good with your room?" Yes / Not really (quick) and at check-out (full) · activity → 1 h after end (full) · whole trip → day after return (trip).

**Flow:** 5 faces → tag chips (positive/negative sets per service) → optional comment → thanks. "Not really" or rating ≤ 2 → "Sorry about that. Want us to fix something now?" → Yes creates a SEV3 ticket linked to the feedback. A 5★ activity = "peak moment" (used by referral rules).

**Tag sets:** Transfer: On time, Driver waited, Clean car, Helped with luggage | Late pickup, Hard to find driver, Unsafe driving. Hotel: Great for kids, Veg-friendly breakfast, Close to beach, Helpful staff | Room smaller than photos, Noisy, Not clean. Activity: Worth the money, Good for elders, Great guide | Too rushed, Crowded, Hidden costs. India-specific (all): Indian food available, Jain options, Hindi-speaking staff, Good for parents.

**AI tagging:** fast Gemini model in JSON mode → `{ ai_tags, sentiment, summary }` from any-language comments (mock: keyword tagging).

**Scoring (`packages/shared/scoring.ts`):**
```
score = (C × m + weighted_sum_of_ratings) / (C + weighted_n)
C = 10; m = average rating of supplier items with the same type + city + price band
(if an expert inspection score exists: m = 0.5 × prior + 0.5 × expert score)
Reviews older than 12 months weigh 0.5. Only verified reviews (linked to a real booking of the reviewer).
```
Required test: new villa with two 5★ reviews, prior 4.3 → (43 + 10) ÷ 12 = **4.42**; established villa, 150 reviews averaging 4.6 → ≈ 4.58 → the new villa ranks **below** it. `/api/cron/scoring` (and on each new feedback) recomputes `bayes_score`, `top_tags` (with counts, positive and negative) and `is_new = n < 5`.

**Booking-time review card** (Ops `/reviews` preview + embeddable component): "4.8 ★ from 2 Holiday Tribe travellers" + **"New on Holiday Tribe"** badge + expert note; top tags with counts including negatives; "Travellers like you" filter (families with kids / couples / with elders). Never hide negatives; no rewards for positive reviews.
**Quality flags:** red row if an item gets 2 ratings ≤ 2 within 30 days; "Remove from Avni defaults" if < 3.8 after 20+ reviews.

---

## 13. Referrals, add-on suggestions, next trip (`packages/shared/nudgeRules.ts`, tested)

**Travel Circle referral moments:** `visa_approved`, `trip_peak` (5★ activity), post-trip day 1 / Trip Story. **Eligibility:** max one referral card per phase; never within 24 h of a SEV1/SEV2 ticket; never if the traveller rated anything ≤ 2 on this trip; never during an open ticket. **Reward (config):** ₹1,500 off the friend's first trip + ₹1,500 credit for the referrer. Share via native share; `/r/[code]` landing captures the friend's phone (demo) → `signed_up`; ops marks `booked` → credit + push "Your friend booked!".

**Add-on suggestions:** max one a day; `in_trip` (or `pre_trip` for eSIM/insurance/room upgrade); never with an open ticket; not 22:00–08:00 local. Score catalog items: +3 free window ≥ duration + 1 h today/tomorrow · +2 tag fit (kids_ok/has_kids, elder_friendly/has_elders, romantic/occasion) · +2 weather fit (rain_ok when rain ≥ 70%, outdoor when clear) · +1 same city · −5 type dismissed before ("Not for me" hides that type for the trip) · −3 if price per person > ₹8,000 on a `mid` budget. Show the best with score ≥ 4, else nothing. "Only N left" only if slots ≤ 3 for real.

**Next-trip seed (post-trip):** rule table from top-rated tags + destination → 2–3 ideas (Bali villas + relaxed → Phuket, Maldives, Langkawi; Dubai + kids → Singapore, Abu Dhabi; Thailand couple → Vietnam, Bali). Card "Loved the villas and slow pace? Three ideas for your next holiday" → "Plan with Avni" (placeholder link to Holiday Tribe's website).

---

## 14. Trip Story (stretch, Phase 9)
Post-trip: pick up to 12 photos + auto stats (days, cities, activities, rough km from coordinates) + a route map drawn as SVG from booking coordinates; animated in-app preview (Reanimated: slow zoom on photos, caption per day, removable end card "Planned with Holiday Tribe"); export a share card image (`react-native-view-shot`) + share sheet with the referral link. Video export optional. Photos stay on the device unless the traveller opts in.

---

## 15. Offline-first architecture
- **Trip pack** (`GET /api/trips/:id/pack`, versioned): trip, members, bookings, document metadata, kit, offline FAQ pairs, emergency info, add-on catalog (display only), signed file URLs (7 days).
- **Sync engine** (`apps/mobile/src/offline/`): SQLite tables mirror the pack + `pack_meta(version, downloaded_at)`; download on first login, on foreground when the version changed, 7 days and 24 h before departure (local reminder), and on "Re-download"; files saved under `documentDirectory/trips/{tripId}/`; all trip screens read SQLite first and refresh in the background (TanStack Query `networkMode: 'offlineFirst'`); outbox for writes with idempotency keys; bundled `sos-fallback.json`; `OfflineBanner` from NetInfo + demo "force offline".
- **Heartbeat:** app posts `/api/heartbeat` every 5 min while in-trip and foregrounded (Guardian uses it to decide on SMS).

---

## 16. Ops Console (Next.js, `apps/web`, shadcn/ui)
- `/login` (ops/admin).
- `/queue` (default): list grouped by severity, polling every 2 s; columns: severity chip, SLA timer (red when breached), trip, traveller, topic, channel, waiting time, assignee. SEV1 pinned top with sound + flashing border until claimed.
- `/tickets/[id]`: left = chat (traveller / Avni / ops; tool calls collapsed); right = AI summary, trip timeline, last location (maps link), quick actions: Claim, Call traveller (tel:), Send SMS, Mark resolved, Escalate to SEV1, Goodwill credit (₹). Reply box with templates.
- `/trips`, `/trips/[id]`: overview, members, bookings, **visa status control**, **Guardian simulator**, **demo clock**, edits history, feedback.
- `/edits`: agent-led requests; "Send quote" (amount, note, expiry).
- `/sms`: SMS log + "Simulate inbound SMS".
- `/reviews`: supplier items with Bayesian score, n, raw average, top tags, flags; booking-time review card preview.
- `/kpis`: dashboard (Section 17).
- `/r/[code]`: public referral landing (no login).

---

## 17. Analytics, North Star and KPI dashboard
**Events** (to `analytics_events`; also PostHog if a key exists): app_opened, welcome_viewed, onboarding_completed, offline_pack_downloaded, trip_home_viewed{phase}, voucher_opened{offline}, avni_message_sent{lang}, avni_tool_called{tool}, ticket_created{severity,channel}, human_first_reply{severity,seconds}, ticket_resolved, sos_opened, sms_fallback_opened, edit_started{kind,mode}, edit_confirmed{diff}, edit_abandoned, guardian_event{kind,action_status}, feedback_submitted{rating,service}, suggestion_shown/accepted/dismissed{type}, referral_shared/converted, llm_tokens{model,in,out}.

**Dashboard `/kpis`** (filter by date range and destination; Recharts; "Demo data" label):
- **North Star: Worry-free trips %** = completed trips with trip rating ≥ 4 AND no SEV1/SEV2 ticket that breached SLA ÷ completed trips.
- Human contacts per trip · SEV1 median time to first human reply (s) + breaches · Attach revenue per trip (confirmed self-serve edits + add-ons ÷ trips) · Repeat + referral share.
- Health: app activation %, offline pack downloaded before departure %, feedback response rate, Guardian saves %, suggestion dismiss rate (guardrail < 70%), share of reviews < 4★ (honesty guardrail), LLM cost per trip in ₹ (tokens × configurable price).

---

## 18. Testing
- **Unit (Vitest):** phase (timezones, boundaries), editRules (≥ 20), triage (≥ 30, incl. Hinglish and Devanagari), scoring (4.42 example, recency), nudgeRules (referral eligibility, suggestion scoring), guardianRules (each trigger), SMS parser, outbox de-dup, money formatting.
- **API integration (Vitest against PGlite or a Neon `test` branch):** 15 scripted Avni conversations with MOCK_LLM (lost passport → SEV1 + fixed reply; "where is my driver" → get_driver_status; "veg food in Ubud" → kit list; "one more night in Seminyak" → price_card; "kal ka mausam?" → weather; "talk to a person" → escalation); edit quote → price changes on re-quote → payment → supplier fails → refund + ticket; Guardian delay 130 min → transfer re-timed + event + push + timeline; inbound SMS (formatted + free text); **access control: a traveller cannot read another trip**.
- **Mobile e2e (Maestro):** onboarding; Trip Home phases via demo clock; offline voucher + SOS + SMS body; edit with Price Card; low rating → ticket.
- **Ops e2e (Playwright):** SEV1 appears with countdown → claim → reply visible via the traveller's messages API; send quote; Guardian simulator.
- **Gates per phase:** typecheck, lint, tests pass; mobile boots without red screens; web builds.

---

## 19. Demo Mode and the presentation script
`DEMO_MODE=true` / `EXPO_PUBLIC_DEMO_MODE=true` enables persona login buttons (Priya / Arjun), the app Demo panel, Ops demo clock + Guardian simulator. Write `DEMO.md` with exact clicks for this ~6-minute path:
1. Priya opens the app after payment → Welcome from Avni → onboarding (veg, kids + elders, relaxed).
2. Day −14: readiness 40%. Ops flips visa to **approved** → push + celebration + Travel Circle card → share.
3. Download the offline pack → "Saved offline" badges.
4. Jump to **arrival 01:30**. Ops: "Delay arrival flight by 130 min" → Guardian alert: pickup moved, villa informed, "Nothing to do."
5. Force offline → open voucher, "Show address to driver", ask Avni "hotel phone number" (offline answer), open SOS, show the SMS body.
6. Online, jump to **Day 3 14:00** → free afternoon → suggestion "Balinese cooking class, ₹3,200 pp, elder-friendly" → Price Card → mock pay → confirmed on timeline.
7. Ask Avni "bhai driver nahi aaya" with "Driver not checked in" simulated → SEV1 → Ops red banner + 60 s countdown → Rahul replies → reply appears in the app.
8. Activity ends → 5★ "Great guide" → peak moment.
9. Jump to **day after return** → trip rating → Trip Story → share with referral link.
10. Ops `/reviews`: new villa "4.42 ★ · New on Holiday Tribe" below the established 4.58 villa; then `/kpis`.

---

## 20. Build phases (in order; stop after each)

**Phase 0: Plan (no code).** Folder structure, packages with versions, Gemini models you'll use, decisions you need from me, risks. Ask me for `DATABASE_URL` (Neon) now, or say you'll start on PGlite. **Wait for OK.**

**Phase 1: Foundations.** Monorepo + tooling; `packages/db` (Drizzle schema from Section 6, migrations, pgvector, client factory for Neon/PGlite); seed (Section 5); `packages/shared` types + zod + `phase.ts` + `money.ts` + `time.ts` with tests; adapter interfaces + mocks; Next.js app skeleton with health route; auth (OTP mock, ops login, JWT, demo-login); access-control helper + tests; README setup.
*Acceptance:* `pnpm typecheck && pnpm test` pass; `pnpm db:migrate && pnpm db:seed` work on PGlite and on Neon; `/api/health` returns DB OK; demo login returns a token.

**Phase 2: Mobile shell + Trip Home + Plan.** Expo app, tokens, component kit, i18n (EN/HI), auth screens, Welcome, onboarding, tabs + HelpFab, Trip Home (3 phases), Plan, Booking detail, Documents, Kit, Visa tracker, Inbox, Settings + Demo panel (demo clock via API).
*Acceptance:* Priya logs in and sees her trip in all three phases by moving the demo clock; Hindi toggle works; design rules followed.

**Phase 3: Offline-first.** Trip pack API, SQLite sync engine, file cache, outbox, OfflineBanner, badges, offline FAQ engine, SOS (logged-out + offline), SMS composer fallback, heartbeat.
*Acceptance:* with "force offline" and real airplane mode, vouchers, addresses, kit, SOS and offline answers work; Maestro offline flow passes.

**Phase 4: Avni chat.** `/api/avni/chat` streaming, functions (10.4), system prompt, mock LLM, Gemini adapter (`@google/genai`, function calling, JSON mode, embeddings), knowledge base + pgvector search, chat UI with cards + quick chips, token logging.
*Acceptance:* the 15 scripted conversations pass with MOCK_LLM=true. Then ask me for the **Gemini API key**; with MOCK_LLM=false the same scripts run on Gemini.

**Phase 5: Support, severity, handover, Ops Console v1.** Triage (rules + model) with tests; tickets; escalation; SLA cron; Help sheet; ticket chat; SMS inbound + mock; Ops login, queue, ticket view, SMS page; SEV1 sound/banner/optional webhook.
*Acceptance:* "bhai driver nahi aaya" at night creates a SEV1 visible in Ops within 2–3 s with a 60 s countdown; ops reply appears in the app; an offline SMS creates a ticket.

**Phase 6: Booking edits.** editRules + tests; edit APIs (evaluate, quote, re-quote, pay, apply, refund); edit screens; Price Card; mock payment sheet (+ Razorpay test adapter); agent-led requests + Ops quotes; Avni `check_edit_rules` + `quote_change`.
*Acceptance:* every rule row tested; price change before payment handled; supplier failure auto-refunds and opens a ticket.

**Phase 7: Avni Guardian.** guardianRules + tests; `/api/cron/guardian`; flight/driver/weather adapters (Open-Meteo real); GuardianAlert; timeline entries; pushes; SMS when offline; Ops simulator.
*Acceptance:* "Delay arrival flight by 130 min" re-times the transfer, informs the hotel (mock), shows the alert in the app within ~5 s (poll), and appears in the timeline and Ops.

**Phase 8: Feedback, scoring, referrals, suggestions, notifications.** Scheduler + flow + AI tagging + scoring + Ops `/reviews` + review card; nudgeRules (referral, add-on, next trip) with tests; Travel Circle + `/r/[code]`; push set with quiet hours.
*Acceptance:* scoring gives 4.42; no referral card within 24 h of SEV1/SEV2; max one suggestion a day; low rating opens a ticket.

**Phase 9: Trip Story (stretch) + analytics + KPI dashboard.** Trip Story preview + share card; events; analytics seed; `/kpis` with North Star and KPIs.
*Acceptance:* dashboard renders all metrics; Trip Story share works on a device.

**Phase 10: Deploy.** Deploy `apps/web` to Vercel (free) with Neon `main` branch; set env vars; set up cron-job.org pings for `/api/cron/*`; point the mobile app's `EXPO_PUBLIC_API_URL` to Vercel; run migrations + seed on Neon; share Expo Go / EAS development build instructions.
*Acceptance:* the demo works from a phone on mobile data against the deployed backend.

**Phase 11: Polish and demo.** Accessibility pass, empty/error states, copy review (warm, short), Trip Home < 1 s from cache, full test suites, README with screenshots, `DEMO.md`, known limitations.
*Acceptance:* the full demo script (Section 19) runs end to end twice without errors with mocks on, and once with Gemini on.

---

## 21. Engineering rules
1. Plan files before each phase, then build. Small commits.
2. Business logic pure and tested in `packages/shared`.
3. Secrets only on the server. The mobile app gets only `EXPO_PUBLIC_*` values and its own JWT.
4. Validate every input with zod; typed errors; never leak stack traces to clients.
5. Time: store UTC; show trip-local with IST secondary; one library (date-fns + date-fns-tz).
6. Money: integer paise; format with `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`.
7. All copy in locale files. Accessibility labels on every icon button.
8. Neon: use the pooled URL in route handlers, the direct URL for migrations; keep queries indexed (trip_id, ticket status/severity, booking start_at).
9. Gemini: keep prompts in files; use JSON mode with zod validation for classifiers; cap output tokens; retry once on 429/5xx with backoff, then fall back to the escalation path.
10. Privacy (India DPDP Act 2023): location only with consent and only in-trip; documents served only through signed, short-lived URLs; send the LLM only the data a task needs; never send passport numbers to the LLM.

---

## 22. Keys I will give you later (ask in the right phase)

| Service | Key | Free source | Phase |
|---|---|---|---|
| Neon | `DATABASE_URL` (pooled) + `DATABASE_URL_UNPOOLED` | neon.tech free project (enable pgvector) | 0–1 |
| Google Gemini | `GEMINI_API_KEY` | Google AI Studio | 4 |
| Vercel | account (no key in code) + optional `BLOB_READ_WRITE_TOKEN` | vercel.com Hobby | 10 |
| cron-job.org | account | cron-job.org | 10 |
| AviationStack | API key | aviationstack.com free plan | optional |
| Twilio | SID, token, number | twilio.com trial | optional |
| Razorpay | test key id/secret | razorpay.com test mode | optional |
| Expo | access token | expo.dev | optional (push) |
| PostHog / Sentry | keys | free tiers | optional |

Open-Meteo needs no key.

---

## 23. Definition of done
- [ ] The demo script (Section 19) runs end to end on a real phone against the deployed Vercel + Neon backend.
- [ ] Every trip fact works offline; SOS works logged-out and offline.
- [ ] A SEV1 from the app or SMS reaches the Ops Console within ~3 s with a 60 s countdown.
- [ ] Self-serve edits always show and re-check the price before payment; agent-led edits flow through ops quotes.
- [ ] Guardian re-times a transfer on a flight delay automatically and tells the traveller calmly.
- [ ] Feedback after each service, AI tags, Bayesian scores and honest review cards work.
- [ ] Referral and add-on cards respect every guardrail.
- [ ] KPI dashboard shows Worry-free trips % and the KPIs.
- [ ] All tests pass; README, DEMO.md, PROGRESS.md, CLAUDE.md are complete.
- [ ] Switching `MOCK_LLM=false` with a valid Gemini key makes Avni use Gemini with no other code changes.

**Now do STEP ZERO, then reply with Phase 0.**
