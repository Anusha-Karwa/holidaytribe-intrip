import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ReferralCard } from '../src/components/Cards';
import { Card, LoadingScreen, Row, Screen, T } from '../src/components/ui';
import { useHome, usePack } from '../src/features/trip';
import { shareReferral, type Nudge } from '../src/features/nudges';
import { fmtDayTime } from '../src/lib/format';
import { useApp } from '../src/stores/app';
import { colors, spacing } from '../src/theme/tokens';

const STEPS = ['documents', 'submitted', 'review', 'approved'] as const;
const STEP_INDEX: Record<string, number> = {
  not_started: -1,
  documents_pending: 0,
  submitted: 1,
  approved: 3,
  rejected: 2,
  not_required: 3,
};

export default function Visa() {
  const { t } = useTranslation();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId).data;
  const home = useHome(tripId).data;
  if (!pack) return <LoadingScreen />;
  const status = home?.visaStatus ?? pack.trip.visaStatus;
  const at = STEP_INDEX[status] ?? -1;
  const nudge = (home as { nudge?: Nudge } | undefined)?.nudge;
  return (
    <>
      <Stack.Screen options={{ title: t('visa.title') }} />
      <Screen edges={[]}>
        <T variant="title">{pack.trip.visaType ?? t('visa.title')}</T>
        {status === 'approved' ? (
          <Card tone="success">
            <T variant="title" style={{ textAlign: 'center' }}>
              {t('visa.celebrate')}
            </T>
          </Card>
        ) : null}
        {status === 'not_required' ? (
          <Card tone="success">
            <T variant="heading">{t('visa.notRequired')}</T>
          </Card>
        ) : (
          <Card>
            {STEPS.map((s, i) => (
              <Row key={s} style={{ minHeight: 44 }}>
                <Ionicons
                  name={i <= at ? 'checkmark-circle' : i === at + 1 ? 'radio-button-on' : 'ellipse-outline'}
                  size={26}
                  color={i <= at ? colors.success : i === at + 1 ? colors.avni : colors.border}
                />
                <T
                  variant={i === at + 1 ? 'bodyBold' : 'body'}
                  color={i <= at + 1 ? colors.ink : colors.inkMuted}
                >
                  {t(`visa.steps.${s}`)}
                </T>
              </Row>
            ))}
          </Card>
        )}
        <Card>
          <T>{t(`visa.next.${status}`)}</T>
          {home?.visaUpdatedAt ? (
            <T variant="caption" color={colors.inkMuted}>
              {t('visa.lastUpdate', { when: fmtDayTime(home.visaUpdatedAt, 'Asia/Kolkata') })}
            </T>
          ) : null}
        </Card>
        {status === 'approved' && nudge?.kind === 'referral' ? (
          <View style={{ gap: spacing.sm }}>
            <ReferralCard
              onShare={() =>
                void shareReferral(t, pack.trip.destinationCountry, 'visa_approved').catch(() => {})
              }
            />
          </View>
        ) : null}
      </Screen>
    </>
  );
}
