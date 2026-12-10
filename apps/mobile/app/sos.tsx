import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../src/components/ui';

export default function Sos() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('sos.title') }} />
      <Screen edges={[]}>
        <EmptyState icon="medkit" title={t('sos.title')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
