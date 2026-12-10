import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../src/components/ui';

export default function Help() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('help.title') }} />
      <Screen edges={[]}>
        <EmptyState icon="help-buoy" title={t('help.title')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
