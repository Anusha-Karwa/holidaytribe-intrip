import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../src/components/ui';

export default function Edit() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('edit.status') }} />
      <Screen edges={[]}>
        <EmptyState icon="create" title={t('edit.status')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
