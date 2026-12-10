import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { EditDecision, EditKind } from '@ht/shared';
import {
  Card,
  ErrorState,
  LoadingScreen,
  Pill,
  PrimaryButton,
  Row,
  SecondaryButton,
  StatusChip,
  T,
} from '../../src/components/ui';
import { useOnline } from '../../src/hooks/useOnline';
import { api, ApiError } from '../../src/lib/api';
import { fmtDayTime, fmtTime } from '../../src/lib/format';
import { inputStyle } from '../../src/theme/styles';
import { colors, spacing } from '../../src/theme/tokens';

interface Option {
  kind: EditKind;
  label: string;
  decision: EditDecision;
}
interface Data {
  booking: { id: string; tripId: string; title: string; type: string; startAt: string };
  options: Option[];
  isLead: boolean;
  timezone: string;
}
interface QuoteRes {
  decision: EditDecision;
  edit: { id: string; status: string };
  ticketId: string | null;
}

const SHIFTS = [-120, -60, -30, 30, 60, 120];
const MEALS = ['vegetarian', 'jain', 'vegan', 'no_preference'] as const;

/** "Change this": allowed changes for a booking (disabled ones say why) → inputs → price or expert request. */
export default function EditBooking() {
  const { t } = useTranslation();
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const online = useOnline();
  const q = useQuery({
    queryKey: ['booking-edits', bookingId],
    queryFn: () => api<Data>(`/api/bookings/${bookingId}/edits`),
  });
  const [kind, setKind] = useState<EditKind | null>(null);
  const [shift, setShift] = useState(60);
  const [meal, setMeal] = useState<(typeof MEALS)[number]>('vegetarian');
  const [nights, setNights] = useState(1);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (q.isLoading) return <LoadingScreen />;
  if (!q.data) return <ErrorState offline={!online} onRetry={() => q.refetch()} />;
  const { booking: b, options, timezone: tz } = q.data;
  const chosen = options.find((o) => o.kind === kind) ?? null;
  const newStartAt = new Date(new Date(b.startAt).getTime() + shift * 60_000).toISOString();

  const payload = (): Record<string, unknown> => {
    switch (kind) {
      case 'pickup_time':
        return { newStartAt };
      case 'meal_preference':
        return { meal };
      case 'extra_night':
        return { nights };
      default:
        return notes.trim() ? { notes: notes.trim() } : {};
    }
  };

  const submit = async () => {
    if (!kind) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<QuoteRes>('/api/edits/quote', {
        body: { tripId: b.tripId, bookingId: b.id, kind, payload: payload() },
      });
      if (r.decision.mode === 'self_serve') router.replace(`/edit/quote/${r.edit.id}`);
      else setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <>
        <Stack.Screen options={{ title: t('edit.agentLed') }} />
        <View style={{ flex: 1, backgroundColor: colors.bg, padding: spacing.lg, gap: spacing.md }}>
          <Card tone="avni">
            <T variant="heading">{t('edit.requested', { expert: t('edit.yourExpert') })}</T>
            <T>{t('edit.agentLedBody')}</T>
          </Card>
          <PrimaryButton title={t('common.done')} onPress={() => router.back()} />
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t('edit.title', { title: b.title }) }} />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.bg }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
      >
        <T variant="heading">{t('edit.allowed')}</T>
        {options.map((o) => {
          const disabled = o.decision.mode === 'blocked';
          const selected = kind === o.kind;
          return (
            <Card
              key={o.kind}
              testID={`edit-option-${o.kind}`}
              onPress={disabled ? undefined : () => setKind(o.kind)}
              style={{
                opacity: disabled ? 0.6 : 1,
                borderColor: selected ? colors.primary : colors.border,
                borderWidth: selected ? 2 : 1,
              }}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="bodyBold">{t(`edit.kinds.${o.kind}`)}</T>
                {o.decision.mode === 'agent_led' ? (
                  <StatusChip kind="pending" label={t('edit.expertChip')} />
                ) : null}
              </Row>
              {o.decision.mode !== 'self_serve' ? (
                <T variant="label" color={colors.inkMuted}>
                  {o.decision.reasonText}
                </T>
              ) : null}
            </Card>
          );
        })}

        {chosen ? (
          <Card style={{ gap: spacing.md }}>
            {kind === 'pickup_time' ? (
              <>
                <T variant="label" color={colors.inkMuted}>
                  {t('edit.currentTime', { time: fmtDayTime(b.startAt, tz) })}
                </T>
                <T variant="bodyBold">{t('edit.newTime')}</T>
                <Row style={{ flexWrap: 'wrap', gap: spacing.sm }}>
                  {SHIFTS.map((m) => (
                    <Pill
                      key={m}
                      testID={`shift-${m}`}
                      label={`${m > 0 ? '+' : '−'}${Math.abs(m) >= 60 ? `${Math.abs(m) / 60} h` : `${Math.abs(m)} min`}`}
                      selected={shift === m}
                      onPress={() => setShift(m)}
                    />
                  ))}
                </Row>
                <T variant="number">{fmtTime(newStartAt, tz)}</T>
              </>
            ) : null}
            {kind === 'meal_preference' ? (
              <>
                <T variant="bodyBold">{t('edit.meal')}</T>
                <Row style={{ flexWrap: 'wrap', gap: spacing.sm }}>
                  {MEALS.map((m) => (
                    <Pill
                      key={m}
                      label={t(`edit.meals.${m}`)}
                      selected={meal === m}
                      onPress={() => setMeal(m)}
                    />
                  ))}
                </Row>
              </>
            ) : null}
            {kind === 'extra_night' ? (
              <>
                <T variant="bodyBold">{t('edit.nights')}</T>
                <Row style={{ gap: spacing.sm }}>
                  {[1, 2, 3].map((n) => (
                    <Pill key={n} label={String(n)} selected={nights === n} onPress={() => setNights(n)} />
                  ))}
                </Row>
              </>
            ) : null}
            {chosen.decision.mode === 'agent_led' ? (
              <>
                <T variant="bodyBold">{t('edit.agentLed')}</T>
                <T variant="label" color={colors.inkMuted}>
                  {t('edit.agentLedBody')}
                </T>
                <TextInput
                  testID="edit-notes"
                  style={[inputStyle, { minHeight: 90, textAlignVertical: 'top', paddingTop: spacing.sm }]}
                  multiline
                  placeholder={t('edit.notes')}
                  placeholderTextColor={colors.inkMuted}
                  value={notes}
                  onChangeText={setNotes}
                />
              </>
            ) : null}
            {error ? <T color={colors.danger}>{error}</T> : null}
            <PrimaryButton
              testID="edit-submit"
              title={chosen.decision.mode === 'agent_led' ? t('edit.request') : t('edit.getPrice')}
              onPress={submit}
              loading={busy}
              disabled={!online}
            />
            <SecondaryButton title={t('edit.keep')} onPress={() => router.back()} />
          </Card>
        ) : null}
      </ScrollView>
    </>
  );
}
