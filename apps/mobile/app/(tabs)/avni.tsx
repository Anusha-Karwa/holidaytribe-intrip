import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { HELP_ISSUES, localHour, type ChatEvent, type HelpIssue, type UiCard } from '@ht/shared';
import {
  AvniAvatar,
  AvniBubble,
  QuickChips,
  TeamBubble,
  ToolChip,
  UserBubble,
} from '../../src/components/Chat';
import { ChatCard } from '../../src/components/ChatCards';
import { toast } from '../../src/components/Toast';
import { Card, IconButton, Row, SecondaryButton, T } from '../../src/components/ui';
import { streamAvni } from '../../src/features/avniStream';
import { answerOffline } from '../../src/features/offlineAnswer';
import { sendHelp } from '../../src/features/support';
import { phaseOf, usePack } from '../../src/features/trip';
import { useOnline } from '../../src/hooks/useOnline';
import { api, OfflineError } from '../../src/lib/api';
import { newId } from '../../src/lib/format';
import { deviceNow, useApp } from '../../src/stores/app';
import { useAuth } from '../../src/stores/auth';
import { inputStyle } from '../../src/theme/styles';
import { colors, spacing } from '../../src/theme/tokens';

interface ChatMsg {
  id: string;
  sender: 'traveller' | 'avni' | 'ops' | 'system';
  body: string;
  cards?: UiCard[];
  tool?: string | null;
  offline?: boolean;
  /** Offline, urgent: offer the SMS path for this issue. */
  smsIssue?: HelpIssue | null;
  urgent?: boolean;
  pending?: boolean;
  createdAt: string;
}
interface ServerMsg {
  id: string;
  sender: ChatMsg['sender'];
  body: string;
  uiCards: UiCard[] | null;
  clientMessageId?: string | null;
  createdAt: string;
}

const CHIPS = ['today', 'driver', 'veg', 'pickup', 'weather', 'person'] as const;
const TOPIC_TO_ISSUE: Record<string, HelpIssue> = {
  transfer: 'stuck',
  medical: 'medical',
  lost_or_stolen: 'lost',
  safety: 'medical',
  flight: 'flight',
  hotel: 'hotel',
  change: 'change',
};

export default function Avni() {
  const { t } = useTranslation();
  const { q: initialQ } = useLocalSearchParams<{ q?: string }>();
  const tripId = useApp((s) => s.activeTripId);
  const profile = useAuth((s) => s.profile);
  const pack = usePack(tripId).data;
  const online = useOnline();
  const [text, setText] = useState('');
  const [local, setLocal] = useState<ChatMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const sentInitial = useRef(false);

  const history = useQuery({
    queryKey: ['messages', tripId],
    enabled: !!tripId && online,
    refetchInterval: busy ? false : 4000,
    queryFn: () => api<{ messages: ServerMsg[] }>(`/api/trips/${tripId}/messages`),
  });

  // Server history + anything local that the server doesn't have yet (streaming, offline answers).
  // Once the server has a turn's traveller message (matched on clientMessageId) its local copies are dropped,
  // so the thread stays in server order (e.g. an ops reply that arrived later shows below it, not above).
  const serverMsgs = history.data?.messages ?? [];
  const serverIds = new Set(serverMsgs.map((m) => m.id));
  const synced = new Set(serverMsgs.flatMap((m) => (m.clientMessageId ? [m.clientMessageId] : [])));
  const isSynced = (m: ChatMsg) =>
    serverIds.has(m.id) || synced.has(m.id) || (!busy && m.id.startsWith('r-') && synced.has(m.id.slice(2)));
  const msgs: ChatMsg[] = [
    ...(history.data?.messages ?? []).map((m) => ({
      id: m.id,
      sender: m.sender,
      body: m.body,
      cards: m.uiCards ?? undefined,
      createdAt: m.createdAt,
    })),
    ...local.filter((m) => !isSynced(m)),
  ];

  const update = (id: string, patch: Partial<ChatMsg> | ((m: ChatMsg) => Partial<ChatMsg>)) =>
    setLocal((l) =>
      l.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)),
    );

  const offlineReply = (q: string) => {
    if (!pack) return;
    const a = answerOffline(pack, q, deviceNow());
    const id = newId();
    const now = new Date().toISOString();
    if (a.kind === 'answer') {
      setLocal((l) => [
        ...l,
        { id, sender: 'avni', body: a.entries.map((e) => e.a).join('\n\n'), offline: true, createdAt: now },
      ]);
      void api('/api/analytics', { body: { name: 'faq_answered_offline', tripId } }).catch(() => {});
    } else if (a.kind === 'urgent') {
      setLocal((l) => [
        ...l,
        {
          id,
          sender: 'avni',
          body: t('offline.urgent'),
          offline: true,
          urgent: true,
          smsIssue: TOPIC_TO_ISSUE[a.topic] ?? 'other',
          createdAt: now,
        },
      ]);
    } else {
      setLocal((l) => [
        ...l,
        { id, sender: 'avni', body: t('offline.noAnswer'), offline: true, smsIssue: 'other', createdAt: now },
      ]);
    }
  };

  const send = async (raw: string, intent?: string) => {
    const message = raw.trim();
    if (!message || !tripId || busy) return;
    setText('');
    const clientMessageId = newId();
    const now = new Date().toISOString();
    setLocal((l) => [
      ...l,
      { id: clientMessageId, sender: 'traveller', body: message, pending: true, createdAt: now },
    ]);
    if (!online) {
      update(clientMessageId, { pending: false });
      offlineReply(message);
      return;
    }
    setBusy(true);
    const replyId = `r-${clientMessageId}`;
    setLocal((l) => [...l, { id: replyId, sender: 'avni', body: '', tool: null, createdAt: now }]);
    try {
      await streamAvni({ tripId, message, clientMessageId, intent }, (e: ChatEvent) => {
        if (e.type === 'tool') update(replyId, { tool: e.name });
        else if (e.type === 'text') update(replyId, (m) => ({ body: m.body + e.delta, tool: null }));
        else if (e.type === 'card') update(replyId, (m) => ({ cards: [...(m.cards ?? []), e.card] }));
        else if (e.type === 'error') update(replyId, { body: t('avni.error'), tool: null });
      });
      update(clientMessageId, { pending: false });
      await history.refetch();
    } catch (err) {
      setLocal((l) => l.filter((m) => m.id !== replyId));
      update(clientMessageId, { pending: false });
      if (err instanceof OfflineError) offlineReply(message);
      else
        setLocal((l) => [
          ...l,
          {
            id: newId(),
            sender: 'avni',
            body: t('avni.error'),
            smsIssue: null,
            createdAt: new Date().toISOString(),
          },
        ]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialQ && !sentInitial.current && tripId && pack) {
      sentInitial.current = true;
      void send(initialQ);
    }
  }, [initialQ, tripId, pack]);

  const smsHelp = async (issue: HelpIssue, q: string) => {
    if (!pack) return;
    const now = deviceNow();
    const r = await sendHelp(
      { tripId: pack.trip.id, tripCode: pack.emergency.tripCode, issue, text: q, phone: profile?.phone },
      { inTrip: phaseOf(pack, now) === 'in_trip', localHour: localHour(now, pack.trip.timezone) },
    ).catch(() => null);
    if (r?.mode === 'sms') toast(r.composerOpened ? t('help.smsReady') : t('help.queued'));
    if (r?.mode === 'ticket') toast(t('help.sent'));
  };

  const lastTraveller = [...msgs].reverse().find((m) => m.sender === 'traveller')?.body ?? '';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Row
        style={{
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.sm,
          justifyContent: 'space-between',
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <Row>
          <AvniAvatar />
          <T variant="heading">{t('avni.title')}</T>
        </Row>
        <SecondaryButton
          testID="talk-to-person"
          title={t('common.talkToPerson')}
          icon="person"
          onPress={() => void send(t('avni.quick.person'), 'talk_to_person')}
        />
      </Row>
      {!online ? (
        <View style={{ backgroundColor: colors.offline, padding: spacing.sm }}>
          <T variant="label" color="#fff" style={{ textAlign: 'center' }}>
            {t('offline.bannerChat')}
          </T>
        </View>
      ) : null}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={80}
      >
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 140 }}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled"
        >
          <AvniBubble>
            <T>{t('avni.greeting', { name: profile?.fullName.split(' ')[0] ?? '' })}</T>
          </AvniBubble>
          {msgs.map((m) => {
            if (m.sender === 'traveller') return <UserBubble key={m.id} text={m.body} pending={m.pending} />;
            const body = (
              <View style={{ gap: spacing.sm }}>
                {m.body ? <T>{m.body}</T> : null}
                {m.offline && !m.smsIssue ? (
                  <T variant="caption" color={colors.inkMuted}>
                    {t('offline.answeredFromTrip')}
                  </T>
                ) : null}
                {m.urgent ? (
                  <SecondaryButton
                    testID="open-sos"
                    title={t('sos.title')}
                    icon="medkit"
                    color={colors.danger}
                    onPress={() => router.push('/sos')}
                  />
                ) : null}
                {m.smsIssue ? (
                  <SecondaryButton
                    testID="send-by-sms"
                    title={t('offline.sendBySms')}
                    icon="chatbox"
                    onPress={() => void smsHelp(m.smsIssue!, lastTraveller || HELP_ISSUES[m.smsIssue!].text)}
                  />
                ) : null}
              </View>
            );
            return (
              <View key={m.id} style={{ gap: spacing.sm }}>
                {m.tool ? (
                  <ToolChip label={t(`avni.tools.${m.tool}`, { defaultValue: t('common.loading') })} />
                ) : null}
                {m.body || m.smsIssue ? (
                  m.sender === 'ops' || m.sender === 'system' ? (
                    <TeamBubble label={t('avni.teamLabel')}>{body}</TeamBubble>
                  ) : (
                    <AvniBubble>{body}</AvniBubble>
                  )
                ) : null}
                {m.cards?.map((c, i) => (
                  <ChatCard key={i} card={c} />
                ))}
              </View>
            );
          })}
        </ScrollView>
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: colors.bg,
            paddingTop: spacing.sm,
            gap: spacing.sm,
          }}
        >
          <QuickChips
            chips={CHIPS.map((c) => ({ key: c, label: t(`avni.quick.${c}`) }))}
            onPick={(k, label) => void send(label, k === 'person' ? 'talk_to_person' : `chip_${k}`)}
          />
          <Row style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
            <TextInput
              testID="avni-input"
              style={[inputStyle, { flex: 1 }]}
              value={text}
              onChangeText={setText}
              placeholder={t('avni.placeholder')}
              onSubmitEditing={() => void send(text)}
              returnKeyType="send"
              editable={!busy}
            />
            <IconButton
              testID="avni-send"
              icon="send"
              label={t('help.send')}
              onPress={() => void send(text)}
            />
          </Row>
        </View>
      </KeyboardAvoidingView>
      {!pack ? (
        <Card>
          <T>{t('common.loading')}</T>
        </Card>
      ) : null}
    </SafeAreaView>
  );
}
