import type { TFunction } from 'i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, Linking, Share } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ReferralCard, SuggestionCard } from '../components/Cards';
import { Card, PrimaryButton, SecondaryButton, T } from '../components/ui';
import { api } from '../lib/api';
import { colors } from '../theme/tokens';
import { requestEdit } from './requestEdit';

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
        onOpen={async () => {
          act.mutate();
          // Ask for a quote and open the Price Card; nothing is booked until the traveller confirms there.
          const msg = await requestEdit(
            p.request ?? { kind: 'add_activity', payload: { addonId: p.addonId } },
          );
          if (msg) Alert.alert(p.title, msg);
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
        <PrimaryButton
          testID="next-trip-plan"
          title={t('home.planWithAvni')}
          onPress={() => {
            act.mutate();
            if (typeof p.url === 'string') void Linking.openURL(p.url);
          }}
        />
        <SecondaryButton title={t('suggest.notForMe')} onPress={() => dismiss.mutate()} />
      </Card>
    );
  }
  return null;
}

/** The one feedback ask (max one a day, from the server scheduler). Never a pop-up. */
export function FeedbackPromptCard({ prompt, tripId }: { prompt: Nudge | null | undefined; tripId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const later = useMutation({
    mutationFn: () => api(`/api/nudges/${prompt!.id}/dismiss`, { body: {} }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['home', tripId] }),
  });
  if (!prompt) return null;
  const p = prompt.payload;
  const open = () =>
    router.push({
      pathname: '/feedback/[bookingId]',
      params: { bookingId: p.bookingId ?? 'trip', stage: p.stage, ...(p.quickRoom ? { quick: 'room' } : {}) },
    });
  return (
    <Card tone="avni" testID="feedback-prompt">
      <T variant="heading">
        {p.quickRoom ? t('feedback.quickRoom') : t('feedback.promptTitle', { title: p.title })}
      </T>
      <T color={colors.inkMuted}>{p.quickRoom ? p.title : t('feedback.promptBody')}</T>
      <PrimaryButton testID="feedback-prompt-open" tone="avni" title={t('feedback.rateIt')} onPress={open} />
      <SecondaryButton title={t('feedback.later')} onPress={() => later.mutate()} />
    </Card>
  );
}
