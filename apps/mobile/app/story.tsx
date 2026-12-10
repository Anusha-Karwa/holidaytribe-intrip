import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../src/components/ui';

export default function Story() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('story.title') }} />
      <Screen edges={[]}>
        <EmptyState icon="film" title={t('story.title')} body={t('common.nothingHere')} />
      </Screen>
    </>
  );
}
