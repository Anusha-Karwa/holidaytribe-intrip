import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, spacing } from '../theme/tokens';
import type { Booking } from '../offline/types';
import { fmtTime } from '../lib/format';
import { formatInTimeZone } from 'date-fns-tz';
import { Card, Row, StatusChip, T, type IconName } from './ui';

export const BOOKING_ICON: Record<Booking['type'], IconName> = {
  flight: 'airplane',
  hotel: 'bed',
  transfer: 'car',
  activity: 'sparkles',
  insurance: 'shield-checkmark',
  visa: 'document-text',
};

export function bookingChip(b: Booking): 'confirmed' | 'pending' | 'changed' | 'cancelled' {
  return b.status;
}

export function TimelineItem({
  booking,
  tz,
  offline,
  onPress,
  guardianNote,
  dayDate,
}: {
  booking: Booking;
  tz: string;
  offline?: boolean;
  onPress: () => void;
  guardianNote?: string | null;
  /** The header day (YYYY-MM-DD); if the booking starts on another date, show that date too. */
  dayDate?: string;
}) {
  const { t } = useTranslation();
  return (
    <Card onPress={onPress} accessibilityLabel={`${booking.title}, ${fmtTime(booking.startAt, tz)}`}>
      <Row style={{ alignItems: 'flex-start' }} gap={spacing.md}>
        <View style={{ width: 52, alignItems: 'center', gap: 4 }}>
          <T variant="label" style={{ fontWeight: '700' }}>
            {booking.type === 'insurance' ? '—' : fmtTime(booking.startAt, tz)}
          </T>
          {dayDate &&
          booking.type !== 'insurance' &&
          formatInTimeZone(new Date(booking.startAt), tz, 'yyyy-MM-dd') !== dayDate ? (
            <T variant="caption" color={colors.inkMuted} style={{ textAlign: 'center' }}>
              {formatInTimeZone(new Date(booking.startAt), tz, 'EEE d MMM')}
            </T>
          ) : null}
          <Ionicons name={BOOKING_ICON[booking.type]} size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Row style={{ flexWrap: 'wrap' }}>
            <StatusChip kind={bookingChip(booking)} />
            {offline ? <StatusChip kind="savedOffline" /> : null}
          </Row>
          <T variant="bodyBold">{booking.title}</T>
          {booking.locationName ? (
            <T variant="label" color={colors.inkMuted}>
              {booking.locationName}
            </T>
          ) : null}
          {guardianNote ? (
            <Row>
              <Ionicons name="shield-checkmark" size={14} color={colors.success} />
              <T variant="caption" color={colors.successInk} style={{ flex: 1 }}>
                {t('plan.byGuardian', { action: guardianNote })}
              </T>
            </Row>
          ) : null}
        </View>
      </Row>
    </Card>
  );
}
