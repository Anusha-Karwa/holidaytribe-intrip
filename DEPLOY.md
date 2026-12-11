# Deploy (Phase 10): Vercel + Neon + cron-job.org + Expo Go

Everything here is on free plans. Nothing below needs a paid account. Allow about 30 minutes.

## 1. Neon (database)

1. Create a project at <https://console.neon.tech> (region close to India, e.g. `aws-ap-southeast-1` Singapore). Keep the `main` branch.
2. Copy two connection strings from **Connect**:
   - **Pooled** (host contains `-pooler`) → `DATABASE_URL`
   - **Direct** (no `-pooler`) → `DATABASE_URL_UNPOOLED` (used for migrations)
3. pgvector is enabled by the first migration (`CREATE EXTENSION IF NOT EXISTS vector`).
4. With `DEMO_MODE=true`, the Vercel build migrates **and seeds an empty database automatically** (demo trips + KPI demo data); it never touches a database that already has data. To do it by hand from your machine instead:

```bash
DATABASE_URL='<pooled>' DATABASE_URL_UNPOOLED='<direct>' pnpm db:migrate
```

```bash
DATABASE_URL='<pooled>' pnpm db:seed
```

Optional, for the `/kpis` demo charts (120 trips marked `HT-DEMO-`, hidden from working lists):

```bash
DATABASE_URL='<pooled>' pnpm db:seed:analytics
```

## 2. Vercel (web app: API + Ops Console + `/r/[code]`)

1. Push the repo to GitHub (private is fine) and **Import** it at <https://vercel.com/new>.
2. **Root Directory:** `apps/web`. Framework: Next.js (detected). `apps/web/vercel.json` already sets the install and build commands (`pnpm install` at the repo root, then `db:migrate`, then `next build`).
3. **Environment variables** (Production and Preview). Generate secrets with `openssl rand -hex 32`.

| Name                                | Value                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------- |
| `DATABASE_URL`                      | Neon pooled URL (required on Vercel; the app refuses to start without it) |
| `DATABASE_URL_UNPOOLED`             | Neon direct URL (migrations at build time)                                |
| `JWT_SECRET`                        | long random string                                                        |
| `CRON_SECRET`                       | long random string (Vercel Cron sends it as a Bearer token)               |
| `PUBLIC_WEB_URL`                    | `https://<your-app>.vercel.app` (referral links)                          |
| `DEMO_MODE`                         | `true` for the demo (persona logins, demo clock, simulator)               |
| `CORS_ORIGINS`                      | only if you host the Expo **web** build elsewhere                         |
| `GEMINI_API_KEY` + `MOCK_LLM=false` | when you want live Avni (otherwise the mock LLM runs)                     |

Leave every other key empty: each service falls back to its mock.

4. Deploy, then check:

```bash
curl https://<your-app>.vercel.app/api/health
```

It should return `{"ok":true,"db":{"ok":true,"driver":"neon",...}}`.

5. After adding a Gemini key, re-embed the knowledge base once (admin login in the console, or):

```bash
curl -X POST https://<your-app>.vercel.app/api/ops/kb/reembed -H 'authorization: Bearer <admin JWT>'
```

## 3. Crons

Vercel Hobby runs crons at most once a day. `vercel.json` schedules the daily jobs:

- `/api/cron/scoring` at 02:00 IST
- `/api/cron/feedback-scheduler` at 08:30 IST

The frequent jobs need a free external pinger. Create a free account at <https://cron-job.org> and add two jobs:

| URL                                          | Every     | Header                                |
| -------------------------------------------- | --------- | ------------------------------------- |
| `https://<app>.vercel.app/api/cron/guardian` | 5 minutes | `Authorization: Bearer <CRON_SECRET>` |
| `https://<app>.vercel.app/api/cron/sla`      | 1 minute  | `Authorization: Bearer <CRON_SECRET>` |

Optionally also add `/api/cron/feedback-scheduler` hourly. In demos the Ops Console also runs the SLA sweep on every queue poll, and the trip page has "Run Guardian now".

## 4. Traveller app as a website (Expo web)

A second Vercel project from the same repo, **Root Directory** `apps/mobile` (`apps/mobile/vercel.json` builds the Expo web export as a single-page app). Env: `EXPO_PUBLIC_API_URL=https://<web-app>.vercel.app`, `EXPO_PUBLIC_DEMO_MODE=true`. Then add the app's address to `CORS_ORIGINS` on the web project and redeploy it.

## 5. Mobile app on a phone (Expo Go)

1. Install **Expo Go** from the Play Store or App Store.
2. In `apps/mobile/.env`, set the API URL:

```
EXPO_PUBLIC_API_URL=https://<your-app>.vercel.app
EXPO_PUBLIC_DEMO_MODE=true
```

3. Start the dev server with a tunnel so the phone can reach it over mobile data:

```bash
pnpm --filter @ht/mobile exec expo start --tunnel
```

4. Scan the QR code with Expo Go (Android) or the Camera app (iOS). Tap **Priya** on the login screen (demo mode) or use OTP `123456`.

### Optional: installable Android APK (EAS, free tier)

```bash
npm i -g eas-cli && eas login
```

Edit `apps/mobile/eas.json` → `build.preview.env.EXPO_PUBLIC_API_URL`, then:

```bash
cd apps/mobile && eas build -p android --profile preview
```

Remote push notifications need an EAS project id (`eas init` writes `extra.eas.projectId` to `app.json`) and `MOCK_PUSH=false` on Vercel. Without it, notifications stay local and in the in-app inbox.

## 5. Acceptance check (Phase 10)

On a phone on mobile data, with the deployed backend:

1. Log in as Priya, then open Trip Home, Plan, a voucher and SOS.
2. Ask Avni "hotel phone number".
3. In the Ops Console (`https://<app>.vercel.app/login`, `ops1@demo.holidaytribe` / `demo1234`), open the Bali trip → "Delay arrival flight by 130 min". The app shows the Guardian alert.
4. In the app, send "bhai driver nahi aaya". The SEV1 appears in the Ops queue with the 60 s countdown.

## Notes

- Files (vouchers, passports) are stored in Postgres and served through signed, short-lived URLs when `BLOB_READ_WRITE_TOKEN` is empty. Add Vercel Blob later if storage grows.
- The `/r/[code]` sign-up rate limit is in memory per serverless instance.
- Rotate `JWT_SECRET` to sign everyone out.
