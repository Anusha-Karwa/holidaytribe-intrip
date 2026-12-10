import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, Share, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingScreen,
  PrimaryButton,
  Row,
  Screen,
  SecondaryButton,
  StatusChip,
  T,
} from '../../src/components/ui';
import { usePack } from '../../src/features/trip';
import { useOnline } from '../../src/hooks/useOnline';
import { api } from '../../src/lib/api';
import { inr } from '../../src/lib/format';
import { useApp } from '../../src/stores/app';
import { colors, spacing } from '../../src/theme/tokens';

interface Me {
  code: string;
  url: string;
  friendRewardPaise: number;
  referrerCreditPaise: number;
  creditPaise: number;
  invites: {
    id: string;
    status: 'shared' | 'signed_up' | 'booked' | 'rewarded';
    inviteePhone: string | null;
    updatedAt: string;
  }[];
}

/** Travel Circle (§13): code, share link, invite status, travel credit. No pressure, no pop-ups. */
export default function Circle() {
  const { t } = useTranslation();
  const online = useOnline();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId);
  const [copied, setCopied] = useState(false);
  const q = useQuery({ queryKey: ['referrals-me'], queryFn: () => api<Me>('/api/referrals/me') });
  const destination = pack.data
    ? pack.data.trip.destinationCities.includes('Ubud')
      ? 'Bali'
      : pack.data.trip.destinationCountry
    : '';

  if (q.isLoading) return <LoadingScreen />;
  if (q.isError || !q.data) return <ErrorState offline={!online} onRetry={() => void q.refetch()} />;
  const me = q.data;

  return (
    <>
      <Stack.Screen options={{ title: t('circle.title') }} />
      <Screen
        edges={[]}
        refreshControl={<RefreshControl refreshing={q.isFetching} onRefresh={() => void q.refetch()} />}
      >
        <Card tone="avni">
          <T variant="heading">{t('circle.title')}</T>
          <T>{t('circle.body')}</T>
          <View style={{ gap: spacing.xs }}>
            <T variant="caption" color={colors.inkMuted}>
              {t('circle.yourCode')}
            </T>
            <T variant="number" testID="referral-code">
              {me.code}
            </T>
          </View>
          <PrimaryButton
            testID="circle-share"
            tone="avni"
            icon="share-social"
            title={t('circle.shareLink')}
            onPress={async () => {
              const r = await api<{ url: string }>('/api/referrals/share', {
                body: { triggerMoment: 'circle_screen', tripId },
              }).catch(() => ({ url: me.url }));
              await Share.share({ message: t('circle.shareMessage', { destination, url: r.url }) }).catch(
                () => {},
              );
            }}
          />
          <SecondaryButton
            title={copied ? t('common.copied') : t('circle.copyCode')}
            onPress={async () => {
              await Clipboard.setStringAsync(me.code);
              setCopied(true);
            }}
          />
        </Card>

        <Card>
          <T variant="bodyBold">{t('circle.credit')}</T>
          <T variant="number" testID="travel-credit">
            {inr(me.creditPaise)}
          </T>
          <T variant="caption" color={colors.inkMuted}>
            {t('circle.terms')}
          </T>
        </Card>

        <T variant="heading">{t('circle.invites')}</T>
        {me.invites.length === 0 ? (
          <EmptyState icon="people" title={t('circle.invites')} body={t('circle.empty')} />
        ) : (
          me.invites.map((i) => (
            <Card key={i.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T>{i.inviteePhone}</T>
                <StatusChip
                  kind={i.status === 'rewarded' || i.status === 'booked' ? 'confirmed' : 'pending'}
                  label={t(`circle.status.${i.status}`)}
                />
              </Row>
            </Card>
          ))
        )}
      </Screen>
    </>
  );
}
