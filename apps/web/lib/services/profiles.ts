import { and, eq, isNull } from 'drizzle-orm';
import { profiles, tripMembers, type Db } from '@ht/db';
import type { AuthClaims } from '@ht/shared';

type Profile = typeof profiles.$inferSelect;

/**
 * Traveller sign-in by phone: existing profile, else link an invited trip_member with that phone
 * (trip pre-loaded, no manual entry), else a fresh profile with no trips.
 */
export async function findOrCreateTraveller(db: Db, phone: string): Promise<Profile> {
  const [existing] = await db.select().from(profiles).where(eq(profiles.phone, phone)).limit(1);
  if (existing) return existing;

  const invited = await db
    .select()
    .from(tripMembers)
    .where(and(eq(tripMembers.phone, phone), isNull(tripMembers.profileId)));
  const [created] = await db
    .insert(profiles)
    .values({
      phone,
      fullName: invited[0]?.name ?? 'Traveller',
      role: 'traveller',
      referralCode: referralCodeFor(invited[0]?.name ?? 'HT', phone),
    })
    .returning();
  for (const m of invited) {
    await db
      .update(tripMembers)
      .set({ profileId: created!.id, joinedAt: new Date() })
      .where(eq(tripMembers.id, m.id));
  }
  return created!;
}

export function referralCodeFor(name: string, phone: string): string {
  const first =
    (name.split(' ')[0] ?? 'HT')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 6) || 'HT';
  return `${first}${phone.slice(-4)}`;
}

export function claimsFor(p: Profile): AuthClaims {
  return { sub: p.id, role: p.role, phone: p.phone ?? undefined, email: p.email ?? undefined };
}

/** Public shape of a profile (never the password hash). */
export function publicProfile(p: Profile) {
  const { passwordHash: _ph, ...rest } = p;
  return rest;
}
