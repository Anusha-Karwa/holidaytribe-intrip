import { router, Stack } from 'expo-router';
import { RefreshControl, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, LoadingScreen, Screen, T } from '../../../src/components/ui';
import { TimelineItem } from '../../../src/components/TimelineItem';
import { useHome, usePack, usePackMeta } from '../../../src/features/trip';
import { fmtDateStr } from '../../../src/lib/format';
import { useApp } from '../../../src/stores/app';
import { colors, spacing } from '../../../src/theme/tokens';
import { addDaysToDateString } from '@ht/shared';
import type { Booking } from '../../../src/offline/types';

export default function Plan() {
  const { t } = useTranslation();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId);
  const meta = usePackMeta(tripId);
  const home = useHome(tripId);
  if (pack.isLoading) return <LoadingScreen />;
  if (!pack.data)
    return (
      <Screen>
        <ErrorState onRetry={() => pack.refetch()} />
      </Screen>
    );
  const p = pack.data;
  const tz = p.trip.timezone;
  const days = new Map<number, Booking[]>();
  for (const b of p.bookings) days.set(b.dayIndex, [...(days.get(b.dayIndex) ?? []), b]);
  const guardianNote = (b: Booking) =>
    home.data?.guardian.find((g) => g.bookingId === b.id && g.actionStatus === 'auto_done')?.actionTaken ??
    null;
  return (
    <>
      <Stack.Screen options={{ title: t('plan.title') }} />
      <Screen
        edges={[]}
        refreshControl={
          <RefreshControl
            refreshing={pack.isFetching}
            onRefresh={() => {
              void pack.refetch();
              void home.refetch();
            }}
          />
        }
      >
        {days.size === 0 ? <EmptyState title={t('plan.empty')} /> : null}
        {[...days.entries()]
          .sort(([a], [b]) => a - b)
          .map(([day, items]) => (
            <View key={day} style={{ gap: spacing.sm }}>
              <T variant="heading" accessibilityRole="header" color={colors.primary}>
                {day < 1
                  ? t('plan.beforeTrip')
                  : `${t('plan.dayHeader', { n: day, date: fmtDateStr(addDaysToDateString(p.trip.startDate, day - 1)) })}${items[0]?.locationName && items[0].type === 'hotel' ? ` · ${p.trip.destinationCities.find((c) => items[0]!.title.includes(c) || items[0]!.locationName === c) ?? ''}` : ''}`}
              </T>
              {items.map((b) => (
                <TimelineItem
                  key={b.id}
                  booking={b}
                  tz={tz}
                  dayDate={day >= 1 ? addDaysToDateString(p.trip.startDate, day - 1) : undefined}
                  offline={!!meta.data}
                  guardianNote={guardianNote(b)}
                  onPress={() => router.push(`/plan/${b.id}`)}
                />
              ))}
            </View>
          ))}
      </Screen>
    </>
  );
}
