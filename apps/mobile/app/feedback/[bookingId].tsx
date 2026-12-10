import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { FEEDBACK_TAGS, feedbackServiceFor, INDIA_TAGS } from '@ht/shared';
import { Card, Pill, PrimaryButton, Row, SecondaryButton, T } from '../../src/components/ui';
import { tagKey } from '../../src/features/feedback';
import { usePack } from '../../src/features/trip';
import { api, OfflineError } from '../../src/lib/api';
import { newId } from '../../src/lib/format';
import { outboxAdd } from '../../src/offline/db';
import { useApp } from '../../src/stores/app';
import { inputStyle } from '../../src/theme/styles';
import { colors, radius, spacing } from '../../src/theme/tokens';

const FACES = ['😣', '🙁', '😐', '🙂', '😍'];

type Step = 'rate' | 'tags' | 'recovery' | 'thanks' | 'ticket';

/**
 * Feedback (BUILD_SPEC §12): 5 faces → tag chips → optional comment → thanks.
 * Rating ≤ 2 or "Not really" → "Want us to fix something now?" → Yes opens a SEV3 ticket.
 * `bookingId = trip` rates the whole trip; `quick=room` is the morning-after "All good with your room?".
 */
export default function Feedback() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const {
    bookingId,
    stage: stageParam,
    quick,
  } = useLocalSearchParams<{
    bookingId: string;
    stage?: string;
    quick?: string;
  }>();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId);
  const booking = bookingId === 'trip' ? null : pack.data?.bookings.find((b) => b.id === bookingId);
  const service = feedbackServiceFor(bookingId === 'trip' ? null : (booking?.type ?? 'activity'));
  const stage =
    (stageParam as 'quick' | 'full' | 'trip' | undefined) ??
    (bookingId === 'trip' ? 'trip' : service === 'transfer' ? 'quick' : 'full');
  const quickRoom = quick === 'room';
  const title = booking?.title ?? pack.data?.trip.title ?? '';

  const clientId = useRef(newId()).current;
  const [step, setStep] = useState<Step>('rate');
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackId, setFeedbackId] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);

  const chips = useMemo(() => {
    const set = FEEDBACK_TAGS[service];
    const base = rating >= 4 ? set.positive : rating <= 2 ? set.negative : [...set.positive, ...set.negative];
    return [...base, ...(rating >= 3 ? INDIA_TAGS : [])];
  }, [service, rating]);

  async function submit(r: number, notReally = false) {
    if (!tripId) return;
    setBusy(true);
    setError(null);
    const body = {
      tripId,
      bookingId: bookingId === 'trip' ? null : bookingId,
      stage,
      rating: r,
      tags: notReally ? [] : tags,
      comment: comment.trim() || null,
      notReally,
      clientMessageId: clientId,
    };
    try {
      const res = await api<{ id: string; recovery: boolean }>('/api/feedback', { body });
      setFeedbackId(res.id);
      void qc.invalidateQueries({ queryKey: ['home', tripId] });
      setStep(res.recovery ? 'recovery' : 'thanks');
    } catch (err) {
      if (err instanceof OfflineError) {
        // Saved on the phone; sent when back online (the server de-duplicates).
        await outboxAdd({ clientId, path: '/api/feedback', body });
        setQueued(true);
        setStep('thanks');
      } else setError(t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  }

  async function fixNow() {
    if (!feedbackId) return setStep('thanks');
    setBusy(true);
    try {
      await api(`/api/feedback/${feedbackId}/fix`, { body: {} });
      void qc.invalidateQueries({ queryKey: ['home', tripId] });
      setStep('ticket');
    } catch {
      setError(t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Stack.Screen
        options={{ title: bookingId === 'trip' ? t('feedback.rateTrip') : t('feedback.short') }}
      />
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}
        keyboardShouldPersistTaps="handled"
      >
        {step === 'rate' && quickRoom ? (
          <Card>
            <T variant="heading">{t('feedback.quickRoom')}</T>
            <T color={colors.inkMuted}>{title}</T>
            <Row>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  testID="quick-yes"
                  title={t('feedback.yes')}
                  disabled={busy}
                  onPress={() => void submit(5)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  testID="quick-not-really"
                  title={t('feedback.notReally')}
                  disabled={busy}
                  onPress={() => void submit(2, true)}
                />
              </View>
            </Row>
          </Card>
        ) : null}

        {(step === 'rate' && !quickRoom) || step === 'tags' ? (
          <Card>
            <T variant="heading">{t('feedback.title', { title })}</T>
            <T color={colors.inkMuted}>{t('feedback.q')}</T>
            <Row style={{ justifyContent: 'space-between' }}>
              {FACES.map((f, i) => {
                const v = i + 1;
                const on = rating === v;
                return (
                  <Pressable
                    key={v}
                    testID={`face-${v}`}
                    accessibilityRole="button"
                    accessibilityLabel={t(`feedback.faces.${v}`)}
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      setRating(v);
                      setTags([]);
                      setStep('tags');
                    }}
                    style={{
                      alignItems: 'center',
                      padding: spacing.xs,
                      borderRadius: radius.md,
                      borderWidth: 2,
                      borderColor: on ? colors.primary : 'transparent',
                      minWidth: 56,
                    }}
                  >
                    <Text style={{ fontSize: 34, opacity: rating && !on ? 0.45 : 1 }}>{f}</Text>
                    <T variant="caption" color={on ? colors.primary : colors.inkMuted}>
                      {t(`feedback.faces.${v}`)}
                    </T>
                  </Pressable>
                );
              })}
            </Row>
          </Card>
        ) : null}

        {step === 'tags' ? (
          <Card>
            <T variant="bodyBold">
              {rating >= 4
                ? t('feedback.tagsGood')
                : rating <= 2
                  ? t('feedback.tagsBad')
                  : t('feedback.tagsAny')}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {chips.map((tag) => (
                <Pill
                  key={tag}
                  testID={`tag-${tagKey(tag)}`}
                  label={t(`feedbackTags.${tagKey(tag)}`, { defaultValue: tag })}
                  selected={tags.includes(tag)}
                  onPress={() =>
                    setTags((cur) => (cur.includes(tag) ? cur.filter((x) => x !== tag) : [...cur, tag]))
                  }
                />
              ))}
            </View>
            <TextInput
              testID="feedback-comment"
              value={comment}
              onChangeText={setComment}
              placeholder={t('feedback.comment')}
              placeholderTextColor={colors.inkMuted}
              multiline
              maxLength={1000}
              style={[inputStyle, { minHeight: 80, textAlignVertical: 'top' }]}
            />
            {error ? <T color={colors.danger}>{error}</T> : null}
            <PrimaryButton
              testID="feedback-send"
              title={t('feedback.submit')}
              disabled={busy}
              onPress={() => void submit(rating)}
            />
          </Card>
        ) : null}

        {step === 'recovery' ? (
          <Card tone="avni">
            <T variant="heading">{t('feedback.sorry')}</T>
            {error ? <T color={colors.danger}>{error}</T> : null}
            <PrimaryButton
              testID="fix-yes"
              tone="avni"
              title={t('feedback.fixYes')}
              disabled={busy}
              onPress={() => void fixNow()}
            />
            <SecondaryButton testID="fix-no" title={t('feedback.fixNo')} onPress={() => setStep('thanks')} />
          </Card>
        ) : null}

        {step === 'thanks' || step === 'ticket' ? (
          <Card testID="feedback-thanks">
            <T variant="heading">{step === 'ticket' ? t('feedback.ticketOpened') : t('feedback.thanks')}</T>
            {queued ? <T color={colors.inkMuted}>{t('feedback.offlineSaved')}</T> : null}
            <PrimaryButton
              title={t('common.done')}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/trip'))}
            />
          </Card>
        ) : null}
      </ScrollView>
    </>
  );
}
