# DEMO — the 6-minute script (BUILD_SPEC §19)

Two screens side by side: the **app** (phone, Expo Go, or the Expo web build in a 390 px window) and the **Ops Console** (laptop browser).

## Before you start (2 minutes)

1. `apps/web/.env`: `DEMO_MODE=true` and `MOCK_WEATHER=rainy`. Rainy fixes the forecast, so the Day 3 suggestion is always the rain-proof cooking class. With live weather, a clear day can pick the snorkelling trip, and that one goes to an expert quote.
2. `pnpm dev`. For the app, use Expo Go (`pnpm --filter @ht/mobile start`) or the web build (`pnpm --filter @ht/mobile export:web && npx serve apps/mobile/dist -l 8081`).
3. Ops Console: open `http://localhost:3000/login` and sign in as `ops1@demo.holidaytribe` / `demo1234` (Rahul Verma).
4. **Trips** → **Reset demo data** → OK. This re-seeds everything, including the `/kpis` demo trips. Keep the **HT-BALI-2412** trip page open in a tab.
5. App: if you used it before, sign out (Settings → Sign out).

Where things are in the app:

- **Settings / Demo panel:** the ⚙ button next to the Trip Home greeting. It holds _Jump the clock_ and _Force offline_.
- **Help:** the coral **Help** button (bottom right). **SOS** is in Help, or on the login screen.

## The script

**1. Welcome + onboarding (≈ 40 s)**

- App: **Continue as Priya (Bali family)** → Avni's welcome → **Let's get ready**.
- Profile: **Veg**, **Kids**, **Elders**, **Relaxed** → **Continue** → Travel Circle: **Skip for now** → **Go to my trip**.

**2. Day −14, visa approved (≈ 40 s)**

- App: ⚙ → **Day −14**. Trip Home shows "14 days to Bali" and readiness **47%**. Visa is submitted (half done) and the offline pack downloaded itself on login.
- Ops, Bali trip page, **Visa**: click **approved**.
- App: pull to refresh. Readiness goes to **56%**, the visa is ticked, and the Travel Circle card appears (only right after visa approval) → **Share my link**.

**3. Offline pack (≈ 15 s)**

- App: ⚙ → **Offline pack** shows the version and download time (**Try again** downloads it again).
- **Plan** tab: every booking carries a **Saved offline** badge.

**4. Arrival 01:30, flight delayed (≈ 40 s)**

- App: ⚙ → **Arrival 01:30**.
- Ops, Bali trip page, **Guardian simulator**: **Delay arrival flight by 130 min**.
- App, Trip Home: the Guardian alert appears within a few seconds: "Your flight is 2h 10m late. I've moved your pickup to 04:20 and told Sawah Indah Private Pool Villas. Nothing to do." → **Got it**. The timeline marks the change "by Avni Guardian".

**5. No internet (≈ 60 s)**

- App: ⚙ → **Force offline**. The grey "You're offline" banner appears.
- **Plan** → the airport transfer → **Open voucher**, then **Show to driver** (full-screen address in Bahasa Indonesia).
- **Avni** tab → type "hotel phone number". The answer comes from the saved trip ("Answered from your saved trip").
- **Help → SOS**: local emergency numbers, hotel, nearest hospital and consulate all work offline. Tap **Alert Holiday Tribe** to show the SMS: on a phone the SMS app opens with the trip code, location and severity filled in. **Cancel it** on a phone.
  - On the web build there is no SMS app, so the alert is queued and reaches Ops as a SEV1 once you are back online. Resolve it in the Ops queue before step 6, because suggestions pause while a ticket is open.
- ⚙ → **Force offline** again to go back online.

**6. Free afternoon → suggestion → pay (≈ 50 s)**

- App: ⚙ → **Day 3, 14:00**. Trip Home shows "Rain-proof idea: Balinese cooking class (vegetarian menu)", ₹3,200 per person, elder-friendly → **See details**.
- The Price Card shows the price, what's included, the slot and cancellation terms → **Confirm and pay** → mock payment sheet **Pay (test)**.
- "Confirmed" (about 2 s for the mock supplier). The class is on the Day 3 timeline at 14:30.

**7. "bhai driver nahi aaya", a SEV1 (≈ 60 s)**

- Ops, Bali trip page: **Driver not checked in**. The app shows a Guardian alert (driver late, take an official taxi after 11:20, refunded) → **Got it**.
- App, **Avni** tab: type "bhai driver nahi aaya" → send. Avni skips the AI: a fixed safety reply goes out and a person is called.
- Ops **Queue**: red SEV1 banner, sound, **Reply within 0:60** countdown (it arrived in about 0.5 s in our runs). Open it → **Claim** → type "Rahul here. Calling the driver now, a backup car is 10 min away." → **Send reply**.
- App: Rahul's reply appears in the chat as "Holiday Tribe team".
- Ops: **Mark resolved**. The Guardian "driver late" alert is a second queue item (SEV2): open it → **Claim** → **Mark resolved**.

**8. Activity ends → 5★ (≈ 30 s)**

- Ops, Bali trip page: **Run feedback asks** (the scheduler runs this every hour in production).
- App, Trip Home: "How was …?" card → **Rate it** → 😍 **Loved it** (5) → tag **Great guide** → **Send** → "Thank you! This helps other families." A 5★ marks a peak moment, so the referral card may follow.
  - If the freshest ask is the hotel's quick question ("All good with your room?"), tap **Yes, all good**.

**9. Day after return → trip rating → Trip Story (≈ 50 s)**

- App: ⚙ → **Day after return**. "Welcome home, Priya · 8 days · 2 cities · 5 activities" → **Rate your trip** → 5.
- **Your Trip Story** → **Pick up to 12 photos** (photos stay on the phone) → the card shows days, cities, experiences, rough km and the route map → **Play preview** (slow zoom, a caption per day, "Planned with Holiday Tribe" end card) → **Share story card**. On a phone this opens the share sheet with the image and the referral link; on the web build it copies the text and link.

**10. Ops: reviews and KPIs (≈ 40 s)**

- Ops **Reviews**: the new villa "4.42 ★ · New on Holiday Tribe" sits below the established villa at 4.58, because a few reviews don't beat many.
- Ops **KPIs**: the North Star (worry-free trips), human contacts per trip, SEV1 median first reply against the 60 s SLA, attach revenue, and the health metrics. The page is badged "Demo data" (120 seeded trips). Every chart has **Show table**.

## Run it automatically

`scripts/demo-e2e.cjs` clicks through all 10 steps in headless Chromium and fails on any page error. It needs Playwright: `npm i -g playwright && npx playwright install chromium`.

Start the web app and the Expo web build first (see above), then run:

```bash
NODE_PATH=$(npm root -g) pnpm demo:e2e
```

It resets the demo data first, so you can run it any number of times. It was run end to end several times in a row with mocks on, with no errors.

## With Gemini on

Set `GEMINI_API_KEY` and `MOCK_LLM=false`, then restart.

- Steps 5 and 7 behave the same: offline answers come from the device, and SEV1 skips the AI.
- Avni's other replies come from Gemini, through the same tools.
- After adding the key, re-embed the knowledge base once: admin → `POST /api/ops/kb/reembed`.
