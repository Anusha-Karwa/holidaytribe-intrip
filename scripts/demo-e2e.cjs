// End-to-end run of the DEMO.md script (BUILD_SPEC §19) in headless Chromium.
// Needs: `pnpm dev` (web on :3000, DEMO_MODE=true, MOCK_WEATHER=rainy) and the Expo web build served on :8081
// (`pnpm --filter @ht/mobile export:web && npx serve apps/mobile/dist -l 8081`).
// Usage: node scripts/demo-e2e.cjs [run-label] [screenshot-dir]. It resets the demo data first.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const W = process.env.WEB_URL || 'http://localhost:3000';
const A = process.env.APP_URL || 'http://localhost:8081';
const RUN = process.argv[2] || '1';
const SCALE = Number(process.env.SHOT_SCALE || 1);
const OUT = process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'ht-demo-'));
fs.mkdirSync(OUT, { recursive: true });
const shot = (p, n) => p.screenshot({ path: path.join(OUT, `r${RUN}-${n}.png`) });
const log = (...a) => console.log(`[${RUN}]`, ...a);

(async () => {
  const b = await chromium.launch();
  const errs = [];
  // Sample "photos" for the Trip Story (generated, nothing personal).
  const photos = [];
  const gen = await b.newPage({ viewport: { width: 600, height: 800 } });
  for (const [i, c] of [
    ['1', '#2a9d8f'],
    ['2', '#e76f51'],
    ['3', '#264653'],
  ]) {
    await gen.setContent(
      `<body style="margin:0;height:800px;background:linear-gradient(135deg,${c},#f4a261)"></body>`,
    );
    const f = path.join(OUT, `photo${i}.png`);
    await gen.screenshot({ path: f });
    photos.push(f);
  }
  await gen.close();
  const ops = await b.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: SCALE });
  const op = await ops.newPage();
  op.on('pageerror', (e) => errs.push('ops ' + e.message));
  await op.goto(W + '/login');
  await op.fill('input[type=email]', 'ops1@demo.holidaytribe');
  await op.fill('input[type=password]', 'demo1234');
  await op.getByRole('button', { name: /sign in|log in/i }).click();
  await op.waitForURL(/queue/);
  // Reset
  op.once('dialog', (d) => d.accept());
  await op.goto(W + '/trips');
  await op.getByRole('button', { name: 'Reset demo data' }).click();
  await op.getByText('Demo data reset').waitFor({ timeout: 60000 });
  log('reset ok');
  const bali = await op.locator('tr', { hasText: 'HT-BALI-2412' }).locator('a').first().getAttribute('href');
  log('bali', bali);

  const app = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SCALE });
  const p = await app.newPage();
  p.on('pageerror', (e) => errs.push('app ' + e.message));
  p.on(
    'console',
    (m) => m.type() === 'error' && !/favicon/.test(m.text()) && errs.push('app console ' + m.text()),
  );
  const tid = (id) => p.getByTestId(id);
  const dismissAlerts = async () => {
    // A Guardian alert stays up until the traveller taps "Got it" (one per unseen event).
    for (let i = 0; i < 4 && (await tid('guardian-ok').count()); i++) {
      await tid('guardian-ok').first().click();
      await p.waitForTimeout(700);
    }
  };
  const openSettings = async () => {
    await p.goto(A + '/trip');
    await p.waitForTimeout(1500);
    await dismissAlerts();
    await tid('open-settings').click();
    await tid('force-offline').waitFor({ timeout: 10000 });
  };
  const settings = async (preset) => {
    await openSettings();
    await tid(`preset-${preset}`).click();
    await p.waitForTimeout(1500);
  };

  // 1. Login → Welcome → onboarding
  await p.goto(A + '/login');
  await tid('demo-priya').click();
  await tid('welcome-cta').waitFor({ timeout: 15000 });
  await shot(p, '01-welcome');
  await tid('welcome-cta').click();
  await tid('food-veg').click();
  await tid('who-kids').click();
  await tid('who-elders').click();
  await tid('pace-relaxed').click();
  await tid('onboarding-next').click();
  await tid('circle-next').click();
  await tid('onboarding-finish').click();
  await p.waitForURL(/trip/, { timeout: 15000 });
  log('1 onboarding ok');

  // 2. Day −14, readiness, visa approved
  await settings('day-14');
  await p.goto(A + '/trip');
  await p.waitForTimeout(2500);
  await shot(p, '02-day14');
  log(
    '2 readiness text',
    await p
      .getByText(/%/)
      .first()
      .textContent()
      .catch(() => '?'),
  );
  await op.goto(W + bali);
  await op.getByRole('button', { name: 'approved', exact: true }).click();
  await op.waitForTimeout(1500);
  await p.reload();
  await p.waitForTimeout(3000);
  await shot(p, '02-visa');
  log('2 referral card', await tid('referral-share').count());
  if (await tid('referral-share').count()) {
    await tid('referral-share').click();
    await p.waitForTimeout(800);
    await shot(p, '02-share');
  }

  // 3. Offline pack
  await openSettings();
  await p.waitForTimeout(1000);
  await shot(p, '03-pack');
  await p.goto(A + '/plan');
  await p.waitForTimeout(2000);
  log('3 saved offline badges', await p.getByText(/Saved offline/i).count());

  // 4. Arrival 01:30 + delay
  await settings('arrival');
  await op.goto(W + bali);
  await op.getByRole('button', { name: 'Delay arrival flight by 130 min' }).click();
  await op.waitForTimeout(2000);
  await p.goto(A + '/trip');
  await tid('guardian-ok').waitFor({ timeout: 15000 });
  await shot(p, '04-guardian');
  await tid('guardian-ok').click();
  await p.waitForTimeout(1000);
  log('4 guardian ok');

  // 5. Offline
  await openSettings();
  await tid('force-offline').click();
  await p.waitForTimeout(800);
  await p.goto(A + '/trip');
  await p.waitForTimeout(1500);
  await shot(p, '05-home-offline');
  await p.goto(A + '/plan');
  await p.waitForTimeout(2500);
  await p
    .getByText(/Airport → Ubud|airport/i)
    .first()
    .click({ timeout: 10000 })
    .catch(async () => {
      log('5 plan item not found');
      await shot(p, '05-plan');
    });
  await p.waitForTimeout(1500);
  log(
    '5 voucher btn',
    await tid('open-voucher').count(),
    'show-to-driver',
    await tid('show-to-driver').count(),
  );
  if (await tid('show-to-driver').count()) {
    await tid('show-to-driver').click();
    await p.waitForTimeout(800);
    await shot(p, '05-driver');
    await p.goBack();
  }
  await p.goto(A + '/avni');
  await p.waitForTimeout(1200);
  await tid('avni-input').fill('hotel phone number');
  await tid('avni-send').click();
  await p.waitForTimeout(2500);
  await shot(p, '05-avni-offline');
  await p.goto(A + '/sos');
  await p.waitForTimeout(1500);
  await shot(p, '05-sos');
  await tid('sos-alert-ht').click();
  await p.waitForTimeout(1500);
  await shot(p, '05-sos-sms');
  log('5 sos sms body', await p.getByText(/HT-BALI-2412/).count());
  await openSettings();
  await tid('force-offline').click();
  await p.waitForTimeout(800);

  // The web build has no SMS composer, so the SOS was queued and reaches Ops once online: resolve it.
  await p.waitForTimeout(4000);
  const q = await (await op.request.get(W + '/api/ops/queue')).json();
  for (const t of q.tickets.filter((t) => t.tripId === bali.split('/').pop())) {
    log('5 open ticket', t.severity, t.channel ?? '', (t.subject ?? t.title ?? '').slice(0, 40));
    await op.request.post(W + `/api/ops/tickets/${t.id}/claim`, { data: {} });
    const r = await op.request.post(W + `/api/ops/tickets/${t.id}/resolve`, {
      data: { note: 'Demo: SOS test, traveller is fine.' },
    });
    log('5 resolve', r.status());
  }

  // 6. Day 3 14:00 suggestion → Price Card → pay
  await settings('day3-1400');
  await p.goto(A + '/trip');
  await p.waitForTimeout(3000);
  const g = tid('guardian-ok');
  if (await g.count()) await g.click();
  await shot(p, '06-day3');
  log('6 suggestion', await tid('suggestion-open').count());
  await tid('suggestion-open').click();
  await p.waitForTimeout(2500);
  await shot(p, '06-price');
  await tid('price-confirm').click();
  await p.waitForTimeout(1500);
  await tid('pay-success').click();
  await tid('edit-confirmed').waitFor({ timeout: 20000 });
  await shot(p, '06-confirmed');
  log('6 confirmed');

  // 7. SEV1
  await op.goto(W + bali);
  await op.getByRole('button', { name: 'Driver not checked in' }).click();
  await op.waitForTimeout(1500);
  await p.goto(A + '/avni');
  await p.waitForTimeout(2500);
  if (await tid('guardian-ok').count()) {
    await shot(p, '07-guardian-driver');
    await tid('guardian-ok').click();
    await p.waitForTimeout(500);
  }
  const t0 = Date.now();
  await tid('avni-input').fill('bhai driver nahi aaya');
  await tid('avni-send').click();
  await op.goto(W + '/queue');
  await op.getByText(/SEV1/).first().waitFor({ timeout: 10000 });
  log('7 SEV1 in queue after ms', Date.now() - t0);
  await shot(op, '07-queue');
  await op.locator('a[href^="/tickets/"]').first().click();
  await op.waitForURL(/\/tickets\//);
  await op.waitForTimeout(1200);
  await shot(op, '07-ticket');
  await op.getByRole('button', { name: /claim/i }).first().click();
  await op.waitForTimeout(800);
  await op.locator('textarea').fill('Rahul here. Calling the driver now, a backup car is 10 min away.');
  await op.getByRole('button', { name: 'Send reply' }).click();
  await op.waitForTimeout(1000);
  await p
    .getByText(/Rahul here/)
    .first()
    .waitFor({ timeout: 15000 });
  await shot(p, '07-reply');
  log('7 reply in app');
  await op.getByRole('button', { name: 'Mark resolved' }).click();
  await op.waitForTimeout(1200);
  await shot(op, '07-resolved');
  // The Guardian "driver late" SEV2 for the same incident is a second queue item: resolve it too.
  await op.goto(W + '/queue');
  await op.waitForTimeout(1500);
  const q7 = await (await op.request.get(W + '/api/ops/queue')).json();
  for (const t of q7.tickets.filter((t) => t.tripId === bali.split('/').pop() && t.status !== 'resolved')) {
    await op.request.post(W + `/api/ops/tickets/${t.id}/claim`, { data: {} });
    const r = await op.request.post(W + `/api/ops/tickets/${t.id}/resolve`, { data: {} });
    log('7 resolved extra', t.severity, t.channel, r.status());
  }

  // 8. Activity → 5★
  await op.goto(W + bali);
  await op.getByRole('button', { name: 'Run feedback asks' }).click();
  await op.waitForTimeout(1500);
  await p.goto(A + '/trip');
  await p.waitForTimeout(3000);
  log('8 prompt', await tid('feedback-prompt').count());
  if (await tid('feedback-prompt-open').count()) {
    await tid('feedback-prompt-open').click();
    await p.waitForTimeout(1200);
    if (await tid('quick-yes').count()) {
      await tid('quick-yes').click();
      await p.waitForTimeout(1000);
    } else {
      await tid('face-5').click();
      await p.waitForTimeout(300);
      const chip = p.getByText('Great guide');
      if (await chip.count()) await chip.first().click();
      await tid('feedback-send').click();
      await p.waitForTimeout(1500);
    }
    await shot(p, '08-feedback');
  }

  // 9. Day after return → trip rating → story
  await settings('after-return');
  await p.goto(A + '/trip');
  await p.waitForTimeout(3000);
  await shot(p, '09-after');
  log('9 rate-trip', await tid('rate-trip').count());
  if (await tid('rate-trip').count()) {
    await tid('rate-trip').click();
    await p.waitForTimeout(1200);
    await tid('face-5').click();
    await tid('feedback-send').click();
    await p.waitForTimeout(1500);
    await shot(p, '09-rated');
  }
  await p.goto(A + '/story');
  await p.waitForTimeout(2500);
  const [fc] = await Promise.all([
    p.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null),
    tid('story-pick').click(),
  ]);
  if (fc) await fc.setFiles(photos);
  await p.waitForTimeout(1200);
  await shot(p, '09-story');
  await app.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: A });
  await tid('story-share').click();
  await p.waitForTimeout(1500);
  log('9 story clip', await p.evaluate(() => navigator.clipboard.readText()).catch(() => '?'));

  // 10. Reviews + KPIs
  await op.goto(W + '/reviews');
  await op.waitForTimeout(2500);
  await shot(op, '10-reviews');
  log('10 reviews 4.42', await op.getByText('4.42').count(), '4.58', await op.getByText('4.58').count());
  await op.goto(W + '/kpis');
  await op.waitForTimeout(3000);
  await shot(op, '10-kpis');
  log('screenshots in', OUT);
  log('ERR', errs);
  await b.close();
  if (errs.length) process.exit(1);
})().catch((e) => {
  console.error('FAILED', e.message);
  process.exit(1);
});
