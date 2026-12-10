import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../../src/components/ui';

export default function EditQuote() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('edit.priceTitle') }} />
      <Screen edges={[]}>
        <EmptyState icon="create" title={t('edit.priceTitle')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
