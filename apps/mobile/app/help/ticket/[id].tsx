import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AvniBubble, TeamBubble, UserBubble } from '../../../src/components/Chat';
import { ErrorState, IconButton, LoadingScreen, Row, StatusChip, T } from '../../../src/components/ui';
import { useOnline } from '../../../src/hooks/useOnline';
import { api, OfflineError } from '../../../src/lib/api';
import { newId } from '../../../src/lib/format';
import { outboxAdd } from '../../../src/offline/db';
import { inputStyle } from '../../../src/theme/styles';
import { colors, spacing } from '../../../src/theme/tokens';

interface Msg {
  id: string;
  sender: 'traveller' | 'avni' | 'ops' | 'system';
  body: string;
  clientMessageId: string | null;
  createdAt: string;
}
interface TicketData {
  ticket: { id: string; severity: 'SEV1' | 'SEV2' | 'SEV3' | 'SEV4'; status: string; topic: string };
  messages: Msg[];
}

/** Ticket chat: traveller ↔ Holiday Tribe team. Polls every 3 s; offline messages go to the outbox. */
export default function TicketChat() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const online = useOnline();
  const [text, setText] = useState('');
  const [pending, setPending] = useState<{ id: string; body: string }[]>([]);
  const scroll = useRef<ScrollViewInstance>(null);
  const q = useQuery({
    queryKey: ['ticket', id],
    queryFn: () => api<TicketData>(`/api/tickets/${id}`),
    refetchInterval: 3000,
  });

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    const clientMessageId = newId();
    setText('');
    setPending((p) => [...p, { id: clientMessageId, body }]);
    try {
      await api(`/api/tickets/${id}/messages`, { body: { body, clientMessageId } });
      await qc.invalidateQueries({ queryKey: ['ticket', id] });
    } catch (err) {
      if (err instanceof OfflineError)
        await outboxAdd({
          clientId: clientMessageId,
          path: `/api/tickets/${id}/messages`,
          body: { body, clientMessageId },
        });
    }
  };

  if (q.isLoading) return <LoadingScreen />;
  if (!q.data) return <ErrorState offline={!online} onRetry={() => q.refetch()} />;
  const { ticket, messages } = q.data;
  const delivered = new Set(messages.map((m) => m.clientMessageId).filter(Boolean));
  const stillPending = pending.filter((p) => !delivered.has(p.id));

  return (
    <>
      <Stack.Screen options={{ title: t('help.ticket') }} />
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.bg }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <Row
          style={{
            padding: spacing.md,
            justifyContent: 'space-between',
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          <T variant="bodyBold">
            {t(`help.severity.${ticket.severity}`)} · {ticket.topic.replace(/_/g, ' ')}
          </T>
          <StatusChip
            kind={ticket.status === 'resolved' ? 'confirmed' : 'pending'}
            label={ticket.status === 'resolved' ? t('help.resolved') : t('help.waiting')}
          />
        </Row>
        <ScrollView
          ref={scroll}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {messages.map((m) =>
            m.sender === 'traveller' ? (
              <UserBubble key={m.id} text={m.body} />
            ) : m.sender === 'avni' ? (
              <AvniBubble key={m.id}>
                <T>{m.body}</T>
              </AvniBubble>
            ) : (
              <TeamBubble key={m.id} label={t('avni.teamLabel')}>
                <T>{m.body}</T>
              </TeamBubble>
            ),
          )}
          {stillPending.map((p) => (
            <View key={p.id} style={{ gap: 2 }}>
              <UserBubble text={p.body} pending />
              {!online ? (
                <T variant="caption" color={colors.inkMuted} style={{ alignSelf: 'flex-end' }}>
                  {t('help.pending')}
                </T>
              ) : null}
            </View>
          ))}
        </ScrollView>
        <Row
          style={{
            padding: spacing.md,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <TextInput
            testID="ticket-input"
            style={[inputStyle, { flex: 1 }]}
            value={text}
            onChangeText={setText}
            placeholder={t('help.replyPlaceholder')}
            onSubmitEditing={() => void send()}
            returnKeyType="send"
          />
          <IconButton testID="ticket-send" icon="send" label={t('help.send')} onPress={() => void send()} />
        </Row>
      </KeyboardAvoidingView>
    </>
  );
}
