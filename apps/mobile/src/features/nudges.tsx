import type { TFunction } from 'i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Share } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ReferralCard, SuggestionCard } from '../components/Cards';
import { Card, PrimaryButton, T } from '../components/ui';
import { api } from '../lib/api';
import { colors } from '../theme/tokens';

export interface Nudge {
  id: string;
  kind: 'addon' | 'referral' | 'next_trip' | 'feedback';
  payload: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function shareReferral(t: TFunction, destination: string, trigger: string) {
  const r = await api<{ code: string; url: string }>('/api/referrals/share', {
    body: { triggerMoment: trigger },
  });
  await Share.share({ message: t('circle.shareMessage', { destination, url: r.url }) });
}

/** At most one card from the server's nudge rules (feed card, never a pop-up). */
export function NudgeCard({
  nudge,
  tripId,
  destination,
}: {
  nudge: Nudge | null | undefined;
  tripId: string;
  destination: string;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const dismiss = useMutation({
    mutationFn: () => api(`/api/nudges/${nudge!.id}/dismiss`, { body: {} }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['home', tripId] }),
  });
  const act = useMutation({ mutationFn: () => api(`/api/nudges/${nudge!.id}/act`, { body: {} }) });
  if (!nudge) return null;
  const p = nudge.payload;
  if (nudge.kind === 'addon') {
    return (
      <SuggestionCard
        s={{
          id: p.addonId,
          title: p.title,
          description: p.description,
          pricePaisePerPerson: p.pricePaisePerPerson,
          slotsLeft: p.slotsLeft,
          reason: p.reason,
        }}
        onOpen={() => {
          act.mutate();
          router.push({
            pathname: '/edit/[bookingId]',
            params: { bookingId: p.anchorBookingId, kind: 'add_activity', addonId: p.addonId },
          });
        }}
        onDismiss={() => dismiss.mutate()}
      />
    );
  }
  if (nudge.kind === 'referral') {
    return (
      <ReferralCard
        title={p.title}
        onShare={async () => {
          act.mutate();
          await shareReferral(t, destination, p.moment ?? 'card').catch(() => {});
        }}
        onDismiss={() => dismiss.mutate()}
      />
    );
  }
  if (nudge.kind === 'next_trip') {
    return (
      <Card>
        <T variant="heading">{p.title ?? t('home.nextTrip')}</T>
        {(p.ideas as { name: string; why: string }[]).map((i) => (
          <T key={i.name}>
            <T variant="bodyBold">{i.name}</T>
            <T color={colors.inkMuted}>{` — ${i.why}`}</T>
          </T>
        ))}
        <PrimaryButton title={t('home.planWithAvni')} onPress={() => act.mutate()} />
      </Card>
    );
  }
  return null;
}
