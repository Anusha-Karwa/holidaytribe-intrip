import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../src/components/ui';

export default function Feedback() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('feedback.rateTrip') }} />
      <Screen edges={[]}>
        <EmptyState icon="star" title={t('feedback.rateTrip')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
