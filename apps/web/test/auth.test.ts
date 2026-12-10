import { beforeAll, describe, expect, it } from 'vitest';
import { PERSONAS, TRIP_IDS } from '@ht/db/seed';
import { POST as demoLogin } from '@/app/api/auth/demo-login/route';
import { POST as opsLogin } from '@/app/api/auth/ops/login/route';
import { POST as otpRequest } from '@/app/api/auth/otp/request/route';
import { POST as otpVerify } from '@/app/api/auth/otp/verify/route';
import { POST as refresh } from '@/app/api/auth/refresh/route';
import { GET as health } from '@/app/api/health/route';
import { GET as getMe, PATCH as patchMe } from '@/app/api/me/route';
import { GET as listTrips } from '@/app/api/trips/route';
import { getDbHandle } from '@/lib/db';
import { req } from './helpers';

beforeAll(async () => {
  await getDbHandle(); // migrates + seeds the in-memory PGlite
});

describe('/api/health', () => {
  it('reports DB OK on PGlite', async () => {
    const res = await health();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.db).toMatchObject({ ok: true, driver: 'pglite' });
    expect(body.adapters.llm).toBe('mock');
  });
});

describe('demo login', () => {
  it('returns access + refresh tokens for Priya', async () => {
    const res = await demoLogin(req('/api/auth/demo-login', { body: { persona: 'priya' } }), undefined);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.accessToken).toMatch(/^ey/);
    expect(body.refreshToken).toMatch(/^ey/);
    expect(body.profile.fullName).toBe('Priya Sharma');
    expect(body.profile.passwordHash).toBeUndefined();
  });
  it('rejects unknown personas', async () => {
    const res = await demoLogin(req('/api/auth/demo-login', { body: { persona: 'mallory' } }), undefined);
    expect(res.status).toBe(400);
  });
});

describe('phone OTP', () => {
  it('signs Priya in with mock OTP 123456 and lists her trip', async () => {
    const r1 = await otpRequest(
      req('/api/auth/otp/request', { body: { phone: '+91 98100 00001' } }),
      undefined,
    );
    expect(r1.status).toBe(200);
    expect((await r1.json()).demoHint).toContain('123456');

    const bad = await otpVerify(
      req('/api/auth/otp/verify', { body: { phone: '+919810000001', code: '000000' } }),
      undefined,
    );
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe('otp_invalid');

    const ok = await otpVerify(
      req('/api/auth/otp/verify', { body: { phone: '+919810000001', code: '123456' } }),
      undefined,
    );
    const body = await ok.json();
    expect(ok.status).toBe(200);
    expect(body.profile.id).toBe(PERSONAS.priya.id);

    const trips = await (await listTrips(req('/api/trips', { token: body.accessToken }), undefined)).json();
    expect(trips.trips.map((t: { code: string }) => t.code)).toEqual(['HT-BALI-2412']);
    expect(trips.trips[0]).toMatchObject({ id: TRIP_IDS.bali, phase: 'pre_trip', myRole: 'lead' });
  });
  it('does not accept a code twice', async () => {
    await otpRequest(req('/api/auth/otp/request', { body: { phone: '+919810000002' } }), undefined);
    const a = await otpVerify(
      req('/api/auth/otp/verify', { body: { phone: '+919810000002', code: '123456' } }),
      undefined,
    );
    expect(a.status).toBe(200);
    const b = await otpVerify(
      req('/api/auth/otp/verify', { body: { phone: '+919810000002', code: '123456' } }),
      undefined,
    );
    expect(b.status).toBe(400);
  });
  it('locks after 5 wrong attempts', async () => {
    const phone = '+919810000077';
    await otpRequest(req('/api/auth/otp/request', { body: { phone } }), undefined);
    for (let i = 0; i < 5; i++)
      await otpVerify(req('/api/auth/otp/verify', { body: { phone, code: '999999' } }), undefined);
    const res = await otpVerify(req('/api/auth/otp/verify', { body: { phone, code: '123456' } }), undefined);
    expect(res.status).toBe(429);
  });
  it('rejects phone numbers without a country code', async () => {
    const res = await otpRequest(req('/api/auth/otp/request', { body: { phone: '9810000001' } }), undefined);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('invalid_input');
  });
});

describe('ops login', () => {
  it('accepts the demo ops password and sets an httpOnly cookie', async () => {
    const res = await opsLogin(
      req('/api/auth/ops/login', { body: { email: 'ops1@demo.holidaytribe', password: 'demo1234' } }),
      undefined,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/ht_ops_session=.*HttpOnly/);
    expect((await res.json()).profile.role).toBe('ops');
  });
  it('rejects a wrong password with a generic message', async () => {
    const res = await opsLogin(
      req('/api/auth/ops/login', { body: { email: 'ops1@demo.holidaytribe', password: 'nope' } }),
      undefined,
    );
    expect(res.status).toBe(401);
    expect((await res.json()).error.message).toBe('Email or password is incorrect.');
  });
});

describe('tokens', () => {
  it('refreshes with a refresh token but not with an access token', async () => {
    const login = await (
      await demoLogin(req('/api/auth/demo-login', { body: { persona: 'arjun' } }), undefined)
    ).json();
    const ok = await refresh(
      req('/api/auth/refresh', { body: { refreshToken: login.refreshToken } }),
      undefined,
    );
    expect(ok.status).toBe(200);
    const bad = await refresh(
      req('/api/auth/refresh', { body: { refreshToken: login.accessToken } }),
      undefined,
    );
    expect(bad.status).toBe(401);
  });
  it('rejects missing and tampered tokens', async () => {
    expect((await getMe(req('/api/me'), undefined)).status).toBe(401);
    const login = await (
      await demoLogin(req('/api/auth/demo-login', { body: { persona: 'arjun' } }), undefined)
    ).json();
    const tampered = login.accessToken.slice(0, -4) + 'AAAA';
    expect((await getMe(req('/api/me', { token: tampered }), undefined)).status).toBe(401);
  });
  it('updates the profile via PATCH /api/me', async () => {
    const login = await (
      await demoLogin(req('/api/auth/demo-login', { body: { persona: 'priya' } }), undefined)
    ).json();
    const res = await patchMe(
      req('/api/me', {
        method: 'PATCH',
        token: login.accessToken,
        body: { preferredLanguage: 'hi', foodPref: 'veg', pace: 'relaxed' },
      }),
      undefined,
    );
    expect(res.status).toBe(200);
    expect((await res.json()).profile).toMatchObject({
      preferredLanguage: 'hi',
      foodPref: 'veg',
      pace: 'relaxed',
    });
  });
});
