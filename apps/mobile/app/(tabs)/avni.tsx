import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../src/components/ui';

export default function Avni() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('avni.title') }} />
      <Screen edges={[]}>
        <EmptyState icon="chatbubble-ellipses" title={t('avni.title')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
