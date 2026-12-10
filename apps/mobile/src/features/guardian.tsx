import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { GuardianAlert, type GuardianEventView } from '../components/GuardianAlert';
import { api } from '../lib/api';
import { requestEdit } from './requestEdit';
import { useApp } from '../stores/app';
import { useAuth } from '../stores/auth';
import { useHome } from './trip';

/** Shows the calm full-screen Guardian alert for the newest unseen event (polled via Trip Home data). */
export function GuardianWatcher() {
  const token = useAuth((s) => s.accessToken);
  const tripId = useApp((s) => s.activeTripId);
  const home = useHome(token ? tripId : null);
  const qc = useQueryClient();
  const seen = useMutation({
    mutationFn: (id: string) => api(`/api/guardian/${id}/seen`, { body: {} }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['home', tripId] }),
  });
  const ev = home.data?.guardian.find((g) => !g.seenAt && g.travellerMessage) as
    GuardianEventView | undefined;
  if (!ev || seen.isPending) return null;
  return (
    <GuardianAlert
      event={ev}
      onClose={() => seen.mutate(ev.id)}
      onSwap={() => {
        seen.mutate(ev.id);
        void requestEdit({
          kind: 'add_activity',
          payload: {
            addonId: ev.data?.swapAddonId,
            swapFor: ev.data?.bookingId,
            date: ev.data?.date,
          },
        });
      }}
      onTalk={() => {
        seen.mutate(ev.id);
        router.push({
          pathname: '/help',
          params: { topic: 'guardian', bookingId: ev.data?.bookingId as string | undefined },
        });
      }}
    />
  );
}
