import { eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import { profiles } from '@ht/db';
import { formatINR, REFERRAL_REWARD_PAISE } from '@ht/shared';
import { getDb } from '@/lib/db';
import { SignupForm } from './SignupForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'You’re invited · Holiday Tribe',
  description: 'Get ₹1,500 off your first Holiday Tribe trip.',
  robots: { index: false },
};

/** Travel Circle landing (§13). Shows only the referrer's first name. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const valid = /^[A-Z0-9]{4,20}$/.test(code);
  const [ref] = valid
    ? await (
        await getDb()
      )
        .select({ name: profiles.fullName })
        .from(profiles)
        .where(eq(profiles.referralCode, code))
        .limit(1)
    : [];
  const first = ref?.name.split(' ')[0];
  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center gap-6 p-6">
      <div className="grid gap-2">
        <div className="text-sm font-semibold tracking-wide text-primary">HOLIDAY TRIBE · TRAVEL CIRCLE</div>
        {first ? (
          <>
            <h1 className="text-3xl font-semibold leading-tight">
              {first} invited you: {formatINR(REFERRAL_REWARD_PAISE)} off your first holiday
            </h1>
            <p className="text-ink-muted">
              Holiday Tribe plans family holidays end to end — flights, hotels, visas — with a real expert and
              Avni, your 24×7 travel companion, during the trip.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-semibold">This invite link isn’t valid</h1>
            <p className="text-ink-muted">Ask your friend to share their link again.</p>
          </>
        )}
      </div>
      {first ? <SignupForm code={code} /> : null}
      <p className="text-xs text-ink-muted">
        Demo: we only store your number to apply the offer and to tell {first ?? 'your friend'} you joined.
        One offer per person, on your first booking. Credit valid 12 months.
      </p>
    </main>
  );
}
