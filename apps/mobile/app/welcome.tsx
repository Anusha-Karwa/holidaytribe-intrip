import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AvniAvatar } from '../src/components/Chat';
import { Card, LoadingScreen, PrimaryButton, Row, Screen, SecondaryButton, T } from '../src/components/ui';
import { usePack, useTrips, useNow } from '../src/features/trip';
import { useAuth } from '../src/stores/auth';
import { useApp } from '../src/stores/app';
import { colors, spacing } from '../src/theme/tokens';
import { daysUntilStart } from '@ht/shared';
import { useEffect } from 'react';
import { api } from '../src/lib/api';

/** Post-payment Welcome from Avni. No promotions. */
export default function Welcome() {
  const { t } = useTranslation();
  const profile = useAuth((s) => s.profile);
  useTrips();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId);
  const now = useNow();
  useEffect(() => {
    if (tripId) void api('/api/analytics', { body: { name: 'welcome_viewed', tripId } }).catch(() => {});
  }, [tripId]);
  if (!pack.data) return <LoadingScreen />;
  const trip = pack.data.trip;
  const first = profile?.fullName.split(' ')[0] ?? '';
  const days = Math.max(0, daysUntilStart(trip, now));
  const destination = trip.destinationCities.includes('Ubud') ? 'Bali' : trip.destinationCountry;
  const steps = [t('welcome.stepPassports'), t('welcome.stepVisa'), t('welcome.stepOffline')];
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: spacing.md, marginTop: spacing.xl }}>
        <AvniAvatar size={72} />
        <T variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
          {t('welcome.title', { name: first, destination })}
        </T>
        <T variant="heading" color={colors.inkMuted} style={{ textAlign: 'center' }}>
          {t('welcome.subtitle')}
        </T>
        <T variant="caption" color={colors.avniInk}>
          {t('welcome.from')}
        </T>
      </View>
      <Card>
        <T variant="number" style={{ textAlign: 'center' }}>
          {t('welcome.countdown', { count: days })}
        </T>
      </Card>
      {trip.tripExpertName ? (
        <Card>
          <T variant="caption" color={colors.inkMuted}>
            {t('welcome.expert')}
          </T>
          <T variant="heading">{trip.tripExpertName}</T>
          <Row>
            <View style={{ flex: 1 }}>
              <SecondaryButton
                title={t('common.call')}
                icon="call"
                onPress={() => Linking.openURL(`tel:${trip.tripExpertPhone}`)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <SecondaryButton
                title={t('common.whatsapp')}
                icon="logo-whatsapp"
                onPress={() =>
                  Linking.openURL(`https://wa.me/${(trip.tripExpertPhone ?? '').replace(/\D/g, '')}`)
                }
              />
            </View>
          </Row>
        </Card>
      ) : null}
      <Card>
        <T variant="heading">{t('welcome.nextSteps')}</T>
        {steps.map((s, i) => (
          <Row key={s}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: colors.avniSoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <T variant="label" color={colors.avniInk} style={{ fontWeight: '700' }}>
                {String(i + 1)}
              </T>
            </View>
            <T>{s}</T>
          </Row>
        ))}
      </Card>
      <PrimaryButton
        testID="welcome-cta"
        title={t('welcome.cta')}
        onPress={() => router.push('/onboarding/profile')}
      />
    </Screen>
  );
}
