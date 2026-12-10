import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../src/components/ui';

export default function Circle() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('circle.title') }} />
      <Screen edges={[]}>
        <EmptyState icon="people" title={t('circle.title')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
