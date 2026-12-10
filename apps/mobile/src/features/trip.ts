import i18n from 'i18next';
import { schedulePackReminders } from './push';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, OfflineError } from '../lib/api';
import { loadPack, packMeta } from '../offline/db';
import { syncPack } from '../offline/sync';
import type { Booking, TripPack } from '../offline/types';
import { deviceNow, useApp } from '../stores/app';
import { getTripPhase, localDateString } from '@ht/shared';

export interface TripSummary {
  id: string;
  code: string;
  title: string;
  destinationCountry: string;
  startDate: string;
  endDate: string;
  timezone: string;
  phase: 'pre_trip' | 'in_trip' | 'post_trip';
  myRole: 'lead' | 'co_traveller';
  now: string;
}

export interface HomeData {
  now: string;
  phase: 'pre_trip' | 'in_trip' | 'post_trip';
  daysUntilStart: number;
  dayIndex: number;
  today: string;
  visaStatus: TripPack['trip']['visaStatus'];
  visaUpdatedAt: string | null;
  packVersion: number;
  weather: {
    city: string | null;
    summary: string;
    tempMaxC: number;
    tempMinC: number;
    rainProbabilityMax: number;
  } | null;
  openTickets: { id: string; severity: string; status: string; topic: string }[];
  guardian: {
    id: string;
    kind: string;
    bookingId: string | null;
    detectedAt: string;
    actionStatus: string;
    actionTaken: string | null;
    travellerMessage: string | null;
    data: Record<string, unknown>;
    seenAt: string | null;
  }[];
  passportsUploaded: number;
  members: number;
  hasInsurance: boolean;
  /** At most one feed card (referral / add-on / next-trip ideas). */
  nudge?: {
    id: string;
    kind: 'addon' | 'referral' | 'next_trip' | 'feedback';
    payload: Record<string, unknown>;
  } | null;
  /** At most one feedback ask. */
  feedbackPrompt?: { id: string; kind: 'feedback'; payload: Record<string, unknown> } | null;
}

/** The traveller's trips; picks an active trip (in-trip first, then the next one). */
export function useTrips() {
  const setActive = useApp((s) => s.setActiveTrip);
  const activeTripId = useApp((s) => s.activeTripId);
  const q = useQuery({
    queryKey: ['trips'],
    queryFn: () => api<{ trips: TripSummary[] }>('/api/trips').then((r) => r.trips),
    retry: (n, e) => !(e instanceof OfflineError) && n < 2,
  });
  useEffect(() => {
    if (!q.data?.length) return;
    if (activeTripId && q.data.some((t) => t.id === activeTripId)) return;
    const pick =
      q.data.find((t) => t.phase === 'in_trip') ??
      q.data.find((t) => t.phase === 'pre_trip') ??
      q.data[q.data.length - 1];
    setActive(pick!.id);
  }, [q.data, activeTripId, setActive]);
  return q;
}

/** Offline-first pack: SQLite first, background refresh when the server version changed. */
export function usePack(tripId: string | null) {
  return useQuery({
    queryKey: ['pack', tripId],
    enabled: !!tripId,
    networkMode: 'always',
    staleTime: 30_000,
    queryFn: async () => {
      try {
        await syncPack(tripId!);
      } catch (e) {
        if (!(e instanceof OfflineError)) console.warn('[pack] sync failed', e);
      }
      const pack = await loadPack(tripId!);
      if (pack && getTripPhase(pack.trip, deviceNow()) === 'pre_trip')
        void schedulePackReminders(pack.trip, i18n.t('offline.packOutdated'), i18n.t('offline.download'));
      return pack;
    },
  });
}

export function usePackMeta(tripId: string | null) {
  return useQuery({
    queryKey: ['packMeta', tripId],
    enabled: !!tripId,
    networkMode: 'always',
    queryFn: () => packMeta(tripId!),
  });
}

export function useHome(tripId: string | null) {
  const setServerNow = useApp((s) => s.setServerNow);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['home', tripId],
    enabled: !!tripId,
    refetchInterval: 4000,
    queryFn: () => api<HomeData>(`/api/trips/${tripId}/home`),
    retry: false,
  });
  useEffect(() => {
    if (!q.data) return;
    setServerNow(q.data.now);
    const cached = qc.getQueryData<TripPack | null>(['pack', tripId]);
    if (cached && cached.version !== q.data.packVersion)
      void qc.invalidateQueries({ queryKey: ['pack', tripId] });
  }, [q.data, setServerNow, qc, tripId]);
  return q;
}

/** Device "now" aligned to the server/demo clock, ticking every 20 s. */
export function useNow(): Date {
  const offset = useApp((s) => s.clockOffsetMs);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 20_000);
    return () => clearInterval(id);
  }, []);
  return new Date(Date.now() + offset);
}

export function phaseOf(pack: TripPack, now: Date) {
  return getTripPhase(pack.trip, now);
}

/** Today's items (trip-local) and the next upcoming items. */
export function todayAndNext(pack: TripPack, now: Date) {
  const tz = pack.trip.timezone;
  const today = localDateString(now, tz);
  const real = pack.bookings.filter((b) => b.type !== 'insurance' && b.status !== 'cancelled');
  const todays = real.filter((b) => localDateString(new Date(b.startAt), tz) === today);
  const nextToday = todays.find((b) => new Date(b.endAt ?? b.startAt) > now) ?? null;
  const upcoming = real.filter((b) => new Date(b.startAt) > now && b.id !== nextToday?.id);
  return { todays, nextToday, upcoming };
}

export function findBooking(pack: TripPack | null | undefined, id: string): Booking | undefined {
  return pack?.bookings.find((b) => b.id === id);
}

export { deviceNow };
