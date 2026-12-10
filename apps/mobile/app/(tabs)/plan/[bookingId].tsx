import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  Card,
  Divider,
  ErrorState,
  KeyValue,
  LoadingScreen,
  PrimaryButton,
  Row,
  Screen,
  SecondaryButton,
  StatusChip,
  T,
} from '../../../src/components/ui';
import { findBooking, useNow, usePack, usePackMeta } from '../../../src/features/trip';
import { fileUrl } from '../../../src/lib/api';
import { fmtDayTime, fmtIST, mapsUrl } from '../../../src/lib/format';
import { getFile } from '../../../src/offline/db';
import { useApp } from '../../../src/stores/app';
import { useAuth } from '../../../src/stores/auth';
import { colors, spacing } from '../../../src/theme/tokens';
import { api } from '../../../src/lib/api';

export default function BookingDetail() {
  const { t } = useTranslation();
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId);
  const meta = usePackMeta(tripId);
  const profile = useAuth((s) => s.profile);
  const now = useNow();
  if (pack.isLoading) return <LoadingScreen />;
  const b = findBooking(pack.data, bookingId);
  if (!pack.data || !b)
    return (
      <Screen>
        <ErrorState onRetry={() => pack.refetch()} />
      </Screen>
    );
  const tz = pack.data.trip.timezone;
  const me = pack.data.members.find((m) => m.profileId === profile?.id);
  const lead = pack.data.members.find((m) => m.role === 'lead');
  const isLead = me?.role === 'lead';
  const ended = new Date(b.endAt ?? b.startAt) < now;
  const d = b.details;
  const drv = d.driver as { name?: string; vehicle?: string; plate?: string; phone?: string } | undefined;

  const openVoucher = async () => {
    const local = b.voucherFileId ? await getFile(pack.data!.trip.id, b.voucherFileId) : null;
    const offline = !!local && !local.startsWith('http');
    void api('/api/analytics', { body: { name: 'voucher_opened', tripId, props: { offline } } }).catch(
      () => {},
    );
    const uri = local ?? fileUrl(b.voucherUrl);
    if (!uri) return;
    if (Platform.OS === 'web' || uri.startsWith('http')) await WebBrowser.openBrowserAsync(uri);
    else
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: b.title,
        UTI: 'com.adobe.pdf',
      });
  };

  return (
    <>
      <Stack.Screen options={{ title: b.title }} />
      <Screen edges={[]}>
        <Row style={{ flexWrap: 'wrap' }}>
          <StatusChip kind={b.status} />
          {meta.data ? <StatusChip kind="savedOffline" /> : null}
        </Row>
        <T variant="title">{b.title}</T>
        <Card>
          <T variant="heading">{t('booking.keyFacts')}</T>
          <KeyValue
            label={
              b.type === 'transfer' ? t('booking.pickup') : b.type === 'hotel' ? t('booking.checkIn') : ' '
            }
            value={`${fmtDayTime(b.startAt, tz)}  ·  ${fmtIST(b.startAt)} ${t('common.ist')}`}
          />
          {b.endAt && b.type === 'hotel' ? (
            <KeyValue label={t('booking.checkOut')} value={fmtDayTime(b.endAt, tz)} />
          ) : null}
          <KeyValue label={t('booking.meetingPoint')} value={d.meetingPoint as string} />
          <KeyValue label={t('booking.pnr')} value={d.pnr as string} />
          <KeyValue label={t('booking.confirmation')} value={(d.confirmationNo ?? d.policyNo) as string} />
          {drv?.name ? <KeyValue label={t('booking.driver')} value={drv.name} /> : null}
          {drv?.vehicle ? (
            <KeyValue
              label={t('booking.vehicle')}
              value={[drv.vehicle, drv.plate].filter(Boolean).join(' · ')}
            />
          ) : null}
          {d.roomType ? <KeyValue label="Room" value={d.roomType as string} /> : null}
          {d.mealPlan ? <KeyValue label="Meals" value={d.mealPlan as string} /> : null}
          {d.note ? (
            <T variant="label" color={colors.inkMuted}>
              {d.note as string}
            </T>
          ) : null}
        </Card>
        {b.voucherFileId ? (
          <PrimaryButton
            testID="open-voucher"
            title={t('booking.openVoucher')}
            icon="document-text"
            onPress={openVoucher}
          />
        ) : null}
        {b.addressEn ? (
          <Card>
            <T variant="heading">{t('booking.address')}</T>
            <T>{b.addressEn}</T>
            {b.addressLocal ? (
              <>
                <Divider />
                <T variant="caption" color={colors.inkMuted}>
                  {t('booking.addressLocal')}
                </T>
                <T variant="bodyBold">{b.addressLocal}</T>
              </>
            ) : null}
            <SecondaryButton
              testID="show-to-driver"
              title={t('booking.showToDriver')}
              icon="expand"
              onPress={() => router.push(`/driver/${b.id}`)}
            />
            {b.lat != null && b.lng != null ? (
              <SecondaryButton
                title={t('common.openMaps')}
                icon="map"
                onPress={() => Linking.openURL(mapsUrl(b.lat!, b.lng!))}
              />
            ) : null}
          </Card>
        ) : null}
        {b.supplierPhone || drv?.phone ? (
          <Card>
            <T variant="heading">{t('booking.contact')}</T>
            {drv?.phone ? (
              <SecondaryButton
                title={`${t('common.call')} ${drv.name}`}
                icon="call"
                onPress={() => Linking.openURL(`tel:${drv.phone}`)}
              />
            ) : null}
            {b.supplierPhone ? (
              <SecondaryButton
                title={`${t('common.call')} ${b.supplierName ?? ''}`}
                icon="call"
                onPress={() => Linking.openURL(`tel:${b.supplierPhone}`)}
              />
            ) : null}
          </Card>
        ) : null}
        {b.inclusions.length ? (
          <Card>
            <T variant="heading">{t('booking.inclusions')}</T>
            {b.inclusions.map((i) => (
              <T key={i}>{`• ${i}`}</T>
            ))}
          </Card>
        ) : null}
        {b.cancellationTerms ? (
          <Card>
            <T variant="heading">{t('booking.cancellation')}</T>
            <T>{b.cancellationTerms}</T>
            {b.freeCancelUntil ? (
              <T variant="label" color={colors.inkMuted}>
                {t('booking.freeCancelUntil', { when: fmtDayTime(b.freeCancelUntil, tz) })}
              </T>
            ) : null}
          </Card>
        ) : null}
        <View style={{ gap: spacing.sm }}>
          {b.type !== 'insurance' ? (
            isLead ? (
              <PrimaryButton
                testID="change-this"
                title={t('booking.changeThis')}
                icon="create"
                onPress={() => router.push(`/edit/${b.id}`)}
              />
            ) : (
              <T variant="label" color={colors.inkMuted}>
                {t('booking.leadOnly', { lead: lead?.name.split(' ')[0] ?? '' })}
              </T>
            )
          ) : null}
          {ended && b.type !== 'insurance' && b.type !== 'flight' ? (
            <SecondaryButton
              testID="rate-this"
              title={t('booking.rateThis')}
              icon="star"
              onPress={() => router.push(`/feedback/${b.id}`)}
            />
          ) : null}
          <SecondaryButton
            title={t('booking.helpWithThis')}
            icon="help-buoy"
            color={colors.avniInk}
            onPress={() => router.push({ pathname: '/help', params: { bookingId: b.id } })}
          />
        </View>
      </Screen>
    </>
  );
}
