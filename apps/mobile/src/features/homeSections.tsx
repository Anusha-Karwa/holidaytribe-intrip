import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Linking, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChecklistRing } from '../components/ChecklistRing';
import { Card, IconButton, PrimaryButton, Row, SecondaryButton, StatusChip, T } from '../components/ui';
import { BOOKING_ICON } from '../components/TimelineItem';
import { fmtDay, fmtIST, fmtTime } from '../lib/format';
import type { Booking, TripPack } from '../offline/types';
import { useApp } from '../stores/app';
import { colors, spacing } from '../theme/tokens';
import { computeReadiness, type ReadinessKey } from '@ht/shared';
import type { HomeData } from './trip';

/** Page title with the Settings button (language, offline pack, location, demo panel) on the right. */
export function HomeTitle({ children }: { children: string }) {
  const { t } = useTranslation();
  return (
    <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
      <T variant="title" style={{ flex: 1 }}>
        {children}
      </T>
      <IconButton
        testID="open-settings"
        icon="settings-outline"
        label={t('settings.title')}
        onPress={() => router.push('/settings')}
      />
    </Row>
  );
}

export function Greeting({ name, now, tz }: { name: string; now: Date; tz: string }) {
  const { t } = useTranslation();
  const h = Number(fmtTime(now, tz).slice(0, 2));
  const key = h < 12 ? 'home.greetingMorning' : h < 17 ? 'home.greetingAfternoon' : 'home.greetingEvening';
  return <HomeTitle>{t(key, { name })}</HomeTitle>;
}

export function WeatherLine({ w }: { w: HomeData['weather'] }) {
  const { t } = useTranslation();
  if (!w) return null;
  return (
    <Row>
      <Ionicons
        name={w.rainProbabilityMax >= 60 ? 'rainy' : 'partly-sunny'}
        size={18}
        color={colors.inkMuted}
      />
      <T variant="label" color={colors.inkMuted}>
        {w.city ? `${w.city} · ` : ''}
        {t('home.weather', { summary: w.summary, max: Math.round(w.tempMaxC), min: Math.round(w.tempMinC) })}
        {w.rainProbabilityMax >= 40 ? ` · ${t('home.rainChance', { p: w.rainProbabilityMax })}` : ''}
      </T>
    </Row>
  );
}

export function AskAvniBar() {
  const { t } = useTranslation();
  return (
    <Pressable
      testID="ask-avni"
      onPress={() => router.push('/avni')}
      accessibilityRole="button"
      accessibilityLabel={t('home.askAvni')}
      style={{
        minHeight: 52,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: colors.avni,
        backgroundColor: colors.surface,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.lg,
      }}
    >
      <Ionicons name="chatbubble-ellipses" size={20} color={colors.avni} />
      <T color={colors.inkMuted}>{t('home.askAvni')}</T>
    </Pressable>
  );
}

const READINESS_ROUTE: Record<ReadinessKey, string> = {
  visa: '/visa',
  passports: '/documents',
  insurance: '/documents',
  forex: '/kit/forex',
  packing: '',
  offline: '/settings',
};

export function Readiness({
  pack,
  home,
  offlineDownloaded,
}: {
  pack: TripPack;
  home?: HomeData;
  offlineDownloaded: boolean;
}) {
  const { t } = useTranslation();
  const tripId = pack.trip.id;
  const forex = useApp((s) => !!s.forexPlanned[tripId]);
  const packing = useApp((s) => !!s.packingDone[tripId]);
  const togglePacking = useApp((s) => s.togglePacking);
  const r = computeReadiness({
    visaStatus: home?.visaStatus ?? pack.trip.visaStatus,
    members: home?.members ?? pack.members.length,
    passportsUploaded: home?.passportsUploaded ?? pack.documents.filter((d) => d.kind === 'passport').length,
    hasInsurance: home?.hasInsurance ?? pack.bookings.some((b) => b.type === 'insurance'),
    forexPlanned: forex,
    packingDone: packing,
    offlinePackDownloaded: offlineDownloaded,
  });
  return (
    <Card>
      <Row gap={spacing.lg}>
        <ChecklistRing percent={r.percent} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{t('home.readiness')}</T>
          <T variant="caption" color={colors.inkMuted}>
            {t('home.packingTip')}
          </T>
        </View>
      </Row>
      {r.items.map((it) => (
        <Pressable
          key={it.key}
          testID={`ready-${it.key}`}
          accessibilityRole="button"
          onPress={() =>
            it.key === 'packing' ? togglePacking(tripId) : router.push(READINESS_ROUTE[it.key] as never)
          }
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
        >
          <Ionicons
            name={it.done ? 'checkmark-circle' : 'ellipse-outline'}
            size={22}
            color={it.done ? colors.success : colors.inkMuted}
          />
          <T style={{ flex: 1 }}>{t(`home.checklist.${it.key}`)}</T>
          {it.key === 'passports' ? (
            <T variant="caption" color={colors.inkMuted}>
              {it.detail}
            </T>
          ) : null}
          <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
        </Pressable>
      ))}
    </Card>
  );
}

export function FlightCard({ b, tz }: { b: Booking; tz: string }) {
  const { t } = useTranslation();
  return (
    <Card onPress={() => router.push(`/plan/${b.id}`)} accessibilityLabel={b.title}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="caption" color={colors.inkMuted}>
          {t('home.upcomingFlight')}
        </T>
        <StatusChip kind={b.status} />
      </Row>
      <Row>
        <Ionicons name="airplane" size={22} color={colors.primary} />
        <T variant="heading" style={{ flex: 1 }}>
          {b.title}
        </T>
      </Row>
      <T>
        {`${fmtDay(b.startAt, tz)} · ${fmtTime(b.startAt, tz)}`}
        <T variant="caption" color={colors.inkMuted}>{`  (${fmtIST(b.startAt)} ${t('common.ist')})`}</T>
      </T>
    </Card>
  );
}

/** In-trip Today card: next item, time, place, pickup + driver details, call + "show address to driver". */
export function TodayCard({ b, tz }: { b: Booking | null; tz: string }) {
  const { t } = useTranslation();
  if (!b) {
    return (
      <Card>
        <T variant="caption" color={colors.inkMuted}>
          {t('home.today')}
        </T>
        <T>{t('home.nothingToday')}</T>
      </Card>
    );
  }
  const drv = b.details.driver as
    { name?: string; vehicle?: string; plate?: string; phone?: string } | undefined;
  const target = b.type === 'transfer' ? b : null;
  return (
    <Card style={{ borderColor: colors.primary, borderWidth: 1.5 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="caption" color={colors.inkMuted}>
          {t('home.nextUp')}
        </T>
        <StatusChip kind={b.status} />
      </Row>
      <Row>
        <Ionicons name={BOOKING_ICON[b.type]} size={22} color={colors.primary} />
        <T variant="heading" style={{ flex: 1 }}>
          {b.title}
        </T>
      </Row>
      <T variant="number">
        {fmtTime(b.startAt, tz)}
        <T variant="caption" color={colors.inkMuted}>{`  ${fmtIST(b.startAt)} ${t('common.ist')}`}</T>
      </T>
      {b.details.meetingPoint || b.locationName ? (
        <T color={colors.inkMuted}>{String(b.details.meetingPoint ?? b.locationName)}</T>
      ) : null}
      {drv?.name ? (
        <Card tone="success">
          <T variant="bodyBold">{`${t('booking.driver')}: ${drv.name}`}</T>
          <T variant="label">{[drv.vehicle, drv.plate].filter(Boolean).join(' · ')}</T>
        </Card>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        {drv?.phone ? (
          <PrimaryButton
            testID="call-driver"
            title={t('home.callDriver')}
            icon="call"
            onPress={() => Linking.openURL(`tel:${drv.phone}`)}
          />
        ) : null}
        {target || b.addressLocal ? (
          <SecondaryButton
            testID="show-address"
            title={t('home.showAddress')}
            icon="expand"
            onPress={() =>
              router.push(`/driver/${(b.details.dropoffBookingId as string | undefined) ?? b.id}`)
            }
          />
        ) : null}
      </View>
    </Card>
  );
}

export function GuardianStrip({ home }: { home?: HomeData }) {
  const { t } = useTranslation();
  const latest = home?.guardian[0];
  const ok = !latest || latest.actionStatus === 'none';
  return (
    <Card
      tone={ok ? 'success' : 'warning'}
      onPress={latest ? () => router.push('/plan') : undefined}
      accessibilityLabel={t('home.guardianTitle')}
    >
      <Row>
        <Ionicons name="shield-checkmark" size={20} color={ok ? colors.success : colors.warning} />
        <View style={{ flex: 1 }}>
          <T variant="caption" color={colors.inkMuted}>
            {t('home.guardianTitle')}
          </T>
          <T variant="label" style={{ fontWeight: '600' }}>
            {ok ? t('home.guardianOk') : (latest?.actionTaken ?? latest?.travellerMessage ?? '')}
          </T>
        </View>
      </Row>
    </Card>
  );
}
