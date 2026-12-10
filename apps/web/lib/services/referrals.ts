import { randomInt } from 'node:crypto';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { profiles, referrals, type Db } from '@ht/db';
import { REFERRAL_REWARD_PAISE, REFERRER_CREDIT_PAISE } from '@ht/shared';
import { adapters } from '../adapters';
import { env } from '../env';
import { HttpError, notFound } from '../http';
import { track } from './analytics';

export const referralUrl = (code: string) => `${env().PUBLIC_WEB_URL.replace(/\/$/, '')}/r/${code}`;

/** Every traveller gets a stable code (e.g. PRIYA4821) the first time they open Travel Circle. */
export async function ensureReferralCode(db: Db, profileId: string): Promise<string> {
  const [p] = await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!p) throw notFound('Profile not found.');
  if (p.referralCode) return p.referralCode;
  const base =
    (p.fullName.split(' ')[0] ?? 'HT')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 8) || 'HT';
  for (let i = 0; i < 5; i++) {
    const code = `${base}${randomInt(1000, 10000)}`;
    const [u] = await db
      .update(profiles)
      .set({ referralCode: code })
      .where(and(eq(profiles.id, profileId), isNull(profiles.referralCode)))
      .returning({ code: profiles.referralCode })
      .catch(() => [] as { code: string | null }[]);
    if (u?.code) return u.code;
    const [again] = await db
      .select({ code: profiles.referralCode })
      .from(profiles)
      .where(eq(profiles.id, profileId));
    if (again?.code) return again.code;
  }
  throw new HttpError(503, 'code_unavailable', 'Please try again.');
}

export async function referralMe(db: Db, profileId: string) {
  const code = await ensureReferralCode(db, profileId);
  const [p] = await db
    .select({ credit: profiles.travelCreditPaise })
    .from(profiles)
    .where(eq(profiles.id, profileId));
  const invites = await db
    .select({
      id: referrals.id,
      status: referrals.status,
      inviteePhone: referrals.inviteePhone,
      createdAt: referrals.createdAt,
      updatedAt: referrals.updatedAt,
    })
    .from(referrals)
    .where(and(eq(referrals.referrerId, profileId), sql`${referrals.inviteePhone} is not null`))
    .orderBy(desc(referrals.updatedAt));
  return {
    code,
    url: referralUrl(code),
    friendRewardPaise: REFERRAL_REWARD_PAISE,
    referrerCreditPaise: REFERRER_CREDIT_PAISE,
    creditPaise: p?.credit ?? 0,
    // Friends' numbers are masked: the referrer sees progress, not contact details.
    invites: invites.map((i) => ({ ...i, inviteePhone: maskPhone(i.inviteePhone) })),
  };
}

export const maskPhone = (p: string | null) => (p ? `•••••${p.replace(/\D/g, '').slice(-4)}` : null);

/** Called when the traveller taps Share (the OS share sheet does the sending). */
export async function shareReferral(
  db: Db,
  profileId: string,
  triggerMoment: string,
  tripId?: string | null,
) {
  const code = await ensureReferralCode(db, profileId);
  await track(db, 'referral_shared', { moment: triggerMoment }, { profileId, tripId: tripId ?? null });
  return { code, url: referralUrl(code) };
}

/** Public landing (`/r/[code]`): a friend leaves their phone (demo) → `signed_up`. Idempotent per phone. */
export async function landingSignup(db: Db, code: string, phone: string, name?: string | null) {
  const [ref] = await db
    .select({ id: profiles.id, phone: profiles.phone, name: profiles.fullName })
    .from(profiles)
    .where(eq(profiles.referralCode, code.toUpperCase()))
    .limit(1);
  if (!ref) throw notFound('This invite link is not valid.');
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (ref.phone && ref.phone.replace(/\D/g, '').slice(-10) === digits)
    throw new HttpError(400, 'self_referral', 'You can’t use your own invite.');
  const normalized = `+91${digits}`;
  const [existing] = await db
    .select()
    .from(referrals)
    .where(and(eq(referrals.referrerId, ref.id), eq(referrals.inviteePhone, normalized)))
    .limit(1);
  if (existing) return { referral: existing, referrerFirstName: ref.name.split(' ')[0], duplicate: true };
  const [row] = await db
    .insert(referrals)
    .values({
      referrerId: ref.id,
      code: code.toUpperCase(),
      inviteePhone: normalized,
      status: 'signed_up',
      triggerMoment: name ? `landing:${name.slice(0, 40)}` : 'landing',
      rewardPaise: REFERRAL_REWARD_PAISE,
    })
    .returning();
  await track(db, 'referral_signed_up', {}, { profileId: ref.id });
  return { referral: row!, referrerFirstName: ref.name.split(' ')[0], duplicate: false };
}

/** Ops marks the friend's first trip booked → ₹1,500 credit for the referrer + push. Idempotent. */
export async function markReferralBooked(db: Db, id: string) {
  const [r] = await db.select().from(referrals).where(eq(referrals.id, id)).limit(1);
  if (!r) throw notFound('Referral not found.');
  if (r.status === 'rewarded' || r.status === 'booked') return r;
  const [updated] = await db
    .update(referrals)
    .set({ status: 'rewarded', updatedAt: new Date() })
    .where(and(eq(referrals.id, id), eq(referrals.status, r.status)))
    .returning();
  if (!updated) return r;
  await db
    .update(profiles)
    .set({ travelCreditPaise: sql`${profiles.travelCreditPaise} + ${REFERRER_CREDIT_PAISE}` })
    .where(eq(profiles.id, r.referrerId));
  await adapters().push.send(
    r.referrerId,
    'Your friend booked!',
    'You have ₹1,500 travel credit for your next trip.',
    {
      kind: 'referral',
      route: '/circle',
    },
  );
  await track(db, 'referral_converted', {}, { profileId: r.referrerId });
  return updated;
}

export async function listReferrals(db: Db) {
  return db
    .select({
      id: referrals.id,
      code: referrals.code,
      status: referrals.status,
      inviteePhone: referrals.inviteePhone,
      referrerName: profiles.fullName,
      createdAt: referrals.createdAt,
      updatedAt: referrals.updatedAt,
    })
    .from(referrals)
    .innerJoin(profiles, eq(profiles.id, referrals.referrerId))
    .where(sql`${referrals.inviteePhone} is not null`)
    .orderBy(desc(referrals.updatedAt))
    .limit(200);
}
