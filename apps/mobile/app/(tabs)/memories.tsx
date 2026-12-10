import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../src/components/ui';

export default function Memories() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('memories.title') }} />
      <Screen edges={[]}>
        <EmptyState icon="images" title={t('memories.title')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
