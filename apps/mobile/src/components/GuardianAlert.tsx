import { Ionicons } from '@expo/vector-icons';
import { Modal, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme/tokens';
import { PrimaryButton, SecondaryButton, T } from './ui';

export interface GuardianEventView {
  id: string;
  kind: 'flight_delayed' | 'flight_cancelled' | 'driver_late' | 'rain_forecast' | 'checkin_unconfirmed';
  actionStatus: string;
  actionTaken: string | null;
  travellerMessage: string | null;
  data: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export function delayText(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${m}m` : `${m} min`;
}

/** Calm full-screen modal: What happened / What we did / What you need to do. */
export function GuardianAlert({
  event,
  onClose,
  onTalk,
  onSwap,
}: {
  event: GuardianEventView | null;
  onClose: () => void;
  onTalk: () => void;
  onSwap?: () => void;
}) {
  const { t } = useTranslation();
  if (!event) return null;
  const d = event.data ?? {};
  const title = t(`guardian.titles.${event.kind}`, { delay: delayText(Number(d.delayMinutes ?? 0)) });
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: spacing.xl, gap: spacing.lg }}>
        <View style={{ alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl }}>
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 36,
              backgroundColor: event.actionStatus === 'auto_done' ? colors.successSoft : colors.warningSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name="shield-checkmark"
              size={36}
              color={event.actionStatus === 'auto_done' ? colors.success : colors.warning}
            />
          </View>
          <T variant="caption" color={colors.inkMuted}>
            {t('home.guardianTitle')}
          </T>
          <T variant="title" style={{ textAlign: 'center' }}>
            {title}
          </T>
        </View>
        <Block title={t('guardian.whatHappened')} body={String(d.whatHappened ?? title)} />
        <Block title={t('guardian.whatWeDid')} body={event.actionTaken ?? '—'} />
        <Block
          title={t('guardian.whatYouDo')}
          body={String(
            d.whatYouDo ??
              (event.actionStatus === 'auto_done' ? t('guardian.nothing') : (event.travellerMessage ?? '')),
          )}
          strong
        />
        <View style={{ flex: 1 }} />
        {onSwap && event.kind === 'rain_forecast' && d.swapAddonId ? (
          <PrimaryButton
            testID="guardian-swap"
            title={t('guardian.swap', { title: String(d.swapTitle ?? '') })}
            onPress={onSwap}
          />
        ) : null}
        <PrimaryButton testID="guardian-ok" title={t('guardian.gotIt')} onPress={onClose} />
        <SecondaryButton title={t('common.talkToPerson')} onPress={onTalk} icon="chatbubbles" />
      </SafeAreaView>
    </Modal>
  );
}

function Block({ title, body, strong }: { title: string; body: string; strong?: boolean }) {
  return (
    <View style={{ gap: 4 }}>
      <T variant="caption" color={colors.inkMuted} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
        {title}
      </T>
      <T variant={strong ? 'heading' : 'body'}>{body}</T>
    </View>
  );
}
