import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { localHour, type HelpIssue } from '@ht/shared';
import { LongPressButton } from '../../src/components/LongPressButton';
import { toast } from '../../src/components/Toast';
import {
  Card,
  PrimaryButton,
  Row,
  Screen,
  SecondaryButton,
  StatusChip,
  T,
  type IconName,
} from '../../src/components/ui';
import { phaseOf, usePack } from '../../src/features/trip';
import { getSosLocation, sendHelp, type HelpOutcome } from '../../src/features/support';
import { api } from '../../src/lib/api';
import { SUPPORT_CALL_NUMBER, SUPPORT_SMS_NUMBER } from '../../src/lib/config';
import { useOnline } from '../../src/hooks/useOnline';
import { deviceNow, useApp } from '../../src/stores/app';
import { useAuth } from '../../src/stores/auth';
import { inputStyle } from '../../src/theme/styles';
import { colors, radius, spacing, TOUCH } from '../../src/theme/tokens';

const ISSUES: { key: Exclude<HelpIssue, 'sos'>; icon: IconName; danger?: boolean }[] = [
  { key: 'stuck', icon: 'car', danger: true },
  { key: 'flight', icon: 'airplane' },
  { key: 'hotel', icon: 'bed' },
  { key: 'medical', icon: 'medkit', danger: true },
  { key: 'lost', icon: 'briefcase', danger: true },
  { key: 'change', icon: 'create' },
  { key: 'other', icon: 'chatbubble-ellipses' },
];

interface TicketRow {
  id: string;
  severity: string;
  topic: string;
  status: string;
  createdAt: string;
}

/** Help sheet (BUILD_SPEC §8.2): big buttons, talk to a person, hold-for-SOS. Online → ticket; offline → SMS. */
export default function Help() {
  const { t } = useTranslation();
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const tripId = useApp((s) => s.activeTripId);
  const profile = useAuth((s) => s.profile);
  const pack = usePack(tripId).data;
  const online = useOnline();
  const [issue, setIssue] = useState<Exclude<HelpIssue, 'sos'> | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Extract<HelpOutcome, { mode: 'sms' }> | null>(null);
  const tickets = useQuery({
    queryKey: ['tickets', tripId],
    enabled: !!tripId && online,
    queryFn: () => api<{ tickets: TicketRow[] }>(`/api/trips/${tripId}/tickets`),
  });

  const send = async (which: HelpIssue, body = text) => {
    if (!pack) return;
    setBusy(true);
    try {
      const now = deviceNow();
      const r = await sendHelp(
        {
          tripId: pack.trip.id,
          tripCode: pack.emergency.tripCode,
          issue: which,
          text: body,
          bookingId: bookingId ?? null,
          coords:
            which === 'sos' || which === 'stuck' || which === 'medical' ? await getSosLocation(false) : null,
          phone: profile?.phone,
        },
        { inTrip: phaseOf(pack, now) === 'in_trip', localHour: localHour(now, pack.trip.timezone) },
      );
      if (r.mode === 'ticket') {
        if (which === 'sos') router.replace({ pathname: '/sos', params: { alerted: '1' } });
        else router.replace(`/help/ticket/${r.ticketId}`);
      } else setOutcome(r);
    } catch {
      toast(t('common.errorTitle'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: t('help.title') }} />
      <Screen edges={['bottom']}>
        {outcome ? (
          <Card tone="warning" style={{ gap: spacing.sm }}>
            <T variant="bodyBold">
              {outcome.composerOpened
                ? t('help.smsReady')
                : t('help.smsCopy', { number: SUPPORT_SMS_NUMBER })}
            </T>
            {!outcome.composerOpened ? (
              <>
                <T variant="label" style={{ fontFamily: 'monospace' }}>
                  {outcome.body}
                </T>
                <T variant="caption" color={colors.inkMuted}>
                  {t('help.queued')}
                </T>
                <Row style={{ flexWrap: 'wrap' }}>
                  <SecondaryButton
                    title={t('sos.copyText')}
                    icon="copy"
                    onPress={() =>
                      void Clipboard.setStringAsync(outcome.body).then(() => toast(t('common.copied')))
                    }
                  />
                  <SecondaryButton
                    title={t('help.callUs')}
                    icon="call"
                    onPress={() => Linking.openURL(`tel:${SUPPORT_CALL_NUMBER}`)}
                  />
                </Row>
              </>
            ) : null}
          </Card>
        ) : null}

        <T variant="heading">{t('help.pickIssue')}</T>
        <View style={{ gap: spacing.sm }}>
          {ISSUES.map((i) => (
            <Pressable
              key={i.key}
              testID={`help-${i.key}`}
              onPress={() => setIssue(i.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: issue === i.key }}
              style={{
                minHeight: TOUCH + 12,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                paddingHorizontal: spacing.lg,
                borderRadius: radius.lg,
                borderWidth: issue === i.key ? 2 : 1,
                borderColor: issue === i.key ? colors.primary : colors.border,
                backgroundColor: issue === i.key ? colors.avniSoft : colors.surface,
              }}
            >
              <Ionicons name={i.icon} size={24} color={i.danger ? colors.danger : colors.primary} />
              <T variant="bodyBold" style={{ flex: 1 }}>
                {t(`help.${i.key}`)}
              </T>
            </Pressable>
          ))}
        </View>

        {issue ? (
          <Card style={{ gap: spacing.sm }}>
            <TextInput
              testID="help-text"
              style={[inputStyle, { minHeight: 88, textAlignVertical: 'top' }]}
              multiline
              value={text}
              onChangeText={setText}
              placeholder={t('help.describe')}
              maxLength={1000}
            />
            <PrimaryButton
              testID="help-send"
              title={online ? t('help.send') : t('offline.sendBySms')}
              icon={online ? 'send' : 'chatbox'}
              loading={busy}
              onPress={() => void send(issue)}
            />
          </Card>
        ) : null}

        <SecondaryButton
          testID="help-talk"
          title={t('help.talkNow')}
          icon="person"
          onPress={() => void send('other', text || 'Talk to a person')}
        />
        <LongPressButton
          testID="help-sos"
          label={t('help.sos')}
          hint={t('help.sosHint')}
          onComplete={() => void send('sos', 'SOS')}
        />
        <SecondaryButton
          title={t('sos.title')}
          icon="medkit"
          color={colors.danger}
          onPress={() => router.push('/sos')}
        />

        {tickets.data?.tickets.length ? (
          <View style={{ gap: spacing.sm }}>
            <T variant="heading">{t('help.yourTickets')}</T>
            {tickets.data.tickets.slice(0, 5).map((tk) => (
              <Card key={tk.id} onPress={() => router.push(`/help/ticket/${tk.id}`)}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T variant="bodyBold">
                    {t(`help.severity.${tk.severity}`)} · {tk.topic.replace(/_/g, ' ')}
                  </T>
                  <StatusChip
                    kind={tk.status === 'resolved' ? 'confirmed' : 'pending'}
                    label={tk.status === 'resolved' ? t('help.resolved') : t('help.waiting')}
                  />
                </Row>
              </Card>
            ))}
          </View>
        ) : null}
      </Screen>
    </>
  );
}
