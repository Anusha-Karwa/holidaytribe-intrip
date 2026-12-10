import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { IconButton, T } from '../../src/components/ui';
import { findBooking, usePack } from '../../src/features/trip';
import { useApp } from '../../src/stores/app';
import { colors, spacing } from '../../src/theme/tokens';

/** Full-screen local-script address to show a driver. Works offline (reads the pack). */
export default function DriverCard() {
  const { t } = useTranslation();
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId).data;
  let b = findBooking(pack, bookingId);
  // For a transfer, show the drop-off hotel's address if we know it.
  if (b?.type === 'transfer' && pack) {
    const drop = pack.bookings.find((x) => x.type === 'hotel' && new Date(x.startAt) >= new Date(b!.startAt));
    if (drop) b = drop;
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <Pressable
        style={{ flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.xl }}
        onPress={() => router.back()}
        accessibilityLabel={t('common.close')}
      >
        <View style={{ position: 'absolute', top: spacing.md, right: spacing.md }}>
          <IconButton icon="close" label={t('common.close')} onPress={() => router.back()} size={32} />
        </View>
        <T variant="heading" color={colors.inkMuted}>
          {t('driverCard.subtitle')}
        </T>
        <T style={{ fontSize: 34, lineHeight: 44, fontWeight: '800' }}>
          {b?.addressLocal ?? b?.addressEn ?? '—'}
        </T>
        {b?.supplierPhone ? (
          <T style={{ fontSize: 26, fontWeight: '700' }}>{`☎ ${b.supplierPhone}`}</T>
        ) : null}
        <T variant="label" color={colors.inkMuted}>
          {b?.addressEn}
        </T>
      </Pressable>
    </SafeAreaView>
  );
}
