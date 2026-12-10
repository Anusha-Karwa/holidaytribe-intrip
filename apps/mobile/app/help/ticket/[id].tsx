import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../../src/components/ui';

export default function Ticket() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('help.ticket') }} />
      <Screen edges={[]}>
        <EmptyState icon="chatbubbles" title={t('help.ticket')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
