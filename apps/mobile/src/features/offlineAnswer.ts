import { getTripPhase, localHour, triage, type Severity } from '@ht/shared';
import { createFaqSearch } from '../offline/faqSearch';
import type { FaqEntry, TripPack } from '../offline/types';

export type OfflineAnswer =
  | { kind: 'urgent'; severity: Severity; topic: string }
  | { kind: 'answer'; entries: FaqEntry[] }
  | { kind: 'none' };

const cache = new WeakMap<TripPack, ReturnType<typeof createFaqSearch>>();

/**
 * Offline Avni (BUILD_SPEC §10.6): device triage first (SEV1/SEV2 never get a canned FAQ answer —
 * they get the SMS/SOS path), then the fuzzy FAQ engine over the saved trip pack.
 */
export function answerOffline(pack: TripPack, query: string, now: Date): OfflineAnswer {
  const t = triage(query, {
    inTrip: getTripPhase(pack.trip, now) === 'in_trip',
    localHour: localHour(now, pack.trip.timezone),
    bookedNames: pack.bookings.map((b) => b.title),
  });
  if (t.severity === 'SEV1' || t.severity === 'SEV2' || t.needsHuman)
    return { kind: 'urgent', severity: t.severity ?? 'SEV2', topic: t.topic };
  let search = cache.get(pack);
  if (!search) {
    search = createFaqSearch(pack.faq);
    cache.set(pack, search);
  }
  const entries = search(query, 2);
  return entries.length ? { kind: 'answer', entries } : { kind: 'none' };
}
