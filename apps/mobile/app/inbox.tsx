import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingScreen,
  Screen,
  SecondaryButton,
  T,
} from '../src/components/ui';
import { api } from '../src/lib/api';
import { colors } from '../src/theme/tokens';

interface Notif {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export default function Inbox() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ notifications: Notif[]; unread: number }>('/api/notifications'),
    refetchInterval: 15_000,
  });
  const markAll = useMutation({
    mutationFn: () => api('/api/notifications', { body: { all: true } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  if (q.isLoading) return <LoadingScreen />;
  if (q.isError)
    return (
      <Screen edges={[]}>
        <ErrorState onRetry={() => q.refetch()} />
      </Screen>
    );
  const list = q.data?.notifications ?? [];
  return (
    <>
      <Stack.Screen options={{ title: t('inbox.title') }} />
      <Screen edges={[]}>
        {list.length === 0 ? <EmptyState icon="notifications-outline" title={t('inbox.empty')} /> : null}
        {q.data?.unread ? (
          <SecondaryButton title={t('inbox.markAll')} onPress={() => markAll.mutate()} />
        ) : null}
        {list.map((n) => (
          <Card key={n.id} tone={n.readAt ? undefined : 'avni'}>
            <T variant="bodyBold">{n.title}</T>
            <T>{n.body}</T>
            <T variant="caption" color={colors.inkMuted}>
              {new Date(n.createdAt).toLocaleString()}
            </T>
          </Card>
        ))}
      </Screen>
    </>
  );
}
