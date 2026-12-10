import { formatInTimeZone } from 'date-fns-tz';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { RefreshControl, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingScreen,
  PrimaryButton,
  Row,
  Screen,
  StatusChip,
  T,
} from '../../src/components/ui';
import { TimelineItem } from '../../src/components/TimelineItem';
import {
  AskAvniBar,
  FlightCard,
  GuardianStrip,
  Greeting,
  HomeTitle,
  Readiness,
  TodayCard,
  WeatherLine,
} from '../../src/features/homeSections';
import { FeedbackPromptCard, NudgeCard, type Nudge } from '../../src/features/nudges';
import { todayAndNext, useHome, useNow, usePack, usePackMeta, useTrips } from '../../src/features/trip';
import { api } from '../../src/lib/api';
import { fmtIST, fmtTime } from '../../src/lib/format';
import { useOnline } from '../../src/hooks/useOnline';
import { useApp } from '../../src/stores/app';
import { useAuth } from '../../src/stores/auth';
import { colors, spacing } from '../../src/theme/tokens';
import { daysUntilStart, getTripPhase, tripNights } from '@ht/shared';

export default function TripHome() {
  const { t } = useTranslation();
  const trips = useTrips();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId);
  const meta = usePackMeta(tripId);
  const home = useHome(tripId);
  const online = useOnline();
  const now = useNow();
  const profile = useAuth((s) => s.profile);
  const phase = pack.data ? (home.data?.phase ?? getTripPhase(pack.data.trip, now)) : null;

  useEffect(() => {
    if (tripId && phase)
      void api('/api/analytics', { body: { name: 'trip_home_viewed', tripId, props: { phase } } }).catch(
        () => {},
      );
  }, [tripId, phase]);

  if (!tripId && trips.isLoading) return <LoadingScreen />;
  if (!tripId && trips.isError)
    return (
      <Screen>
        <ErrorState offline={!online} onRetry={() => trips.refetch()} />
      </Screen>
    );
  if (!tripId && trips.data?.length === 0)
    return (
      <Screen>
        <EmptyState icon="airplane-outline" title={t('common.nothingHere')} />
      </Screen>
    );
  if (pack.isLoading || !pack.data)
    return pack.isError ? (
      <Screen>
        <ErrorState offline={!online} onRetry={() => pack.refetch()} />
      </Screen>
    ) : (
      <LoadingScreen />
    );

  const p = pack.data;
  const tz = p.trip.timezone;
  const first = profile?.fullName.split(' ')[0] ?? '';
  const destination = p.trip.destinationCities.includes('Ubud') ? 'Bali' : p.trip.destinationCountry;
  const { nextToday, upcoming } = todayAndNext(p, now);
  const openSev12 = (home.data?.openTickets ?? []).some(
    (x) => x.severity === 'SEV1' || x.severity === 'SEV2',
  );
  const nudge = home.data?.nudge as Nudge | null | undefined;
  const prompt = home.data?.feedbackPrompt as Nudge | null | undefined;
  const refresh = (
    <RefreshControl
      refreshing={pack.isFetching || home.isFetching}
      onRefresh={() => {
        void pack.refetch();
        void home.refetch();
        void meta.refetch();
      }}
    />
  );

  if (phase === 'pre_trip') {
    const days = Math.max(0, daysUntilStart(p.trip, now));
    const flight = p.bookings.find((b) => b.type === 'flight' && new Date(b.startAt) > now);
    return (
      <Screen refreshControl={refresh}>
        <View style={{ gap: 4 }}>
          <Greeting name={first} now={now} tz={tz} />
          <T variant="number" color={colors.avniInk} testID="countdown">
            {t('home.countdown', { count: days, destination })}
          </T>
          <WeatherLine w={home.data?.weather ?? null} />
        </View>
        <Readiness pack={p} home={home.data} offlineDownloaded={!!meta.data} />
        <AskAvniBar />
        {flight ? <FlightCard b={flight} tz={tz} /> : null}
        <NudgeCard nudge={nudge} tripId={tripId!} destination={destination} />
      </Screen>
    );
  }

  if (phase === 'in_trip') {
    return (
      <Screen refreshControl={refresh}>
        <View style={{ gap: 4 }}>
          <Greeting name={first} now={now} tz={tz} />
          <Row style={{ flexWrap: 'wrap' }}>
            <T variant="label" color={colors.inkMuted}>
              {t('home.localTime', { time: fmtTime(now, tz), ist: fmtIST(now) })}
            </T>
            {meta.data ? <StatusChip kind="savedOffline" /> : null}
          </Row>
          <WeatherLine w={home.data?.weather ?? null} />
        </View>
        <TodayCard b={nextToday ?? upcoming[0] ?? null} tz={tz} />
        <GuardianStrip home={home.data} />
        <AskAvniBar />
        <T variant="heading">{t('home.comingUp')}</T>
        {upcoming.slice(nextToday ? 0 : 1, nextToday ? 2 : 3).map((b) => (
          <TimelineItem
            key={b.id}
            booking={b}
            tz={tz}
            dayDate={formatInTimeZone(now, tz, 'yyyy-MM-dd')}
            offline={!!meta.data}
            onPress={() => router.push(`/plan/${b.id}`)}
          />
        ))}
        {!openSev12 ? <FeedbackPromptCard prompt={prompt} tripId={tripId!} /> : null}
        {!openSev12 ? <NudgeCard nudge={nudge} tripId={tripId!} destination={destination} /> : null}
      </Screen>
    );
  }

  // post_trip
  const activities = p.bookings.filter((b) => b.type === 'activity').length;
  return (
    <Screen refreshControl={refresh}>
      <HomeTitle>{t('home.welcomeHome', { name: first })}</HomeTitle>
      <T color={colors.inkMuted}>
        {t('home.tripStats', {
          days: tripNights(p.trip) + 1,
          cities: p.trip.destinationCities.length,
          activities,
        })}
      </T>
      <Card tone="avni">
        <T variant="heading">{t('home.rateTrip')}</T>
        <PrimaryButton
          testID="rate-trip"
          tone="avni"
          title={t('feedback.rateTrip')}
          onPress={() => router.push({ pathname: '/feedback/[bookingId]', params: { bookingId: 'trip' } })}
        />
      </Card>
      <Card onPress={() => router.push('/story')}>
        <T variant="heading">{t('story.title')}</T>
        <T color={colors.inkMuted}>{t('memories.storyCta')}</T>
      </Card>
      <FeedbackPromptCard prompt={prompt?.payload.stage === 'trip' ? null : prompt} tripId={tripId!} />
      {/* Referral and next-trip cards only when the server's nudge rules allow (BUILD_SPEC §13). */}
      <NudgeCard nudge={nudge} tripId={tripId!} destination={destination} />
      <View style={{ height: spacing.xl }} />
    </Screen>
  );
}
