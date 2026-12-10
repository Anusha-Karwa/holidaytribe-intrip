import { Ionicons } from '@expo/vector-icons';
import { Stack, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card, LoadingScreen, Row, Screen, StatusChip, T, type IconName } from '../../src/components/ui';
import { usePack, usePackMeta } from '../../src/features/trip';
import { useApp } from '../../src/stores/app';
import { colors } from '../../src/theme/tokens';

const ICONS: Record<string, IconName> = {
  forex: 'cash',
  tipping: 'hand-left',
  plugs: 'flash',
  emergency: 'medkit',
  embassy: 'flag',
  phrases: 'chatbubbles',
  food: 'restaurant',
  etiquette: 'people',
  connectivity: 'wifi',
};
const ORDER = [
  'emergency',
  'food',
  'forex',
  'phrases',
  'embassy',
  'plugs',
  'tipping',
  'etiquette',
  'connectivity',
];

export default function Kit() {
  const { t } = useTranslation();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId).data;
  const meta = usePackMeta(tripId).data;
  if (!pack) return <LoadingScreen />;
  const sections = ORDER.filter((s) => pack.kit.some((k) => k.section === s));
  return (
    <>
      <Stack.Screen options={{ title: t('kit.title') }} />
      <Screen edges={[]}>
        {sections.map((s) => (
          <Card key={s} onPress={() => router.push(`/kit/${s}`)} accessibilityLabel={t(`kit.sections.${s}`)}>
            <Row>
              <Ionicons name={ICONS[s] ?? 'information-circle'} size={22} color={colors.primary} />
              <T variant="bodyBold" style={{ flex: 1 }}>
                {t(`kit.sections.${s}`)}
              </T>
              {meta ? <StatusChip kind="savedOffline" /> : null}
              <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
            </Row>
          </Card>
        ))}
      </Screen>
    </>
  );
}
