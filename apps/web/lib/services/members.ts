import { eq } from 'drizzle-orm';
import { profiles, tripMembers, type Db } from '@ht/db';

/** If the invitee already has an account, link it now; otherwise it links on their first OTP sign-in. */
export async function findOrLinkInvitee(db: Db, memberId: string, phone: string) {
  const [p] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.phone, phone)).limit(1);
  if (p)
    await db
      .update(tripMembers)
      .set({ profileId: p.id, joinedAt: new Date() })
      .where(eq(tripMembers.id, memberId));
}
