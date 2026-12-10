import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { UiCard } from '@ht/shared';
import { PriceCard } from '../../../src/components/PriceCard';
import {
  Card,
  ErrorState,
  LoadingScreen,
  PrimaryButton,
  Row,
  SecondaryButton,
  T,
} from '../../../src/components/ui';
import { useOnline } from '../../../src/hooks/useOnline';
import { api, ApiError } from '../../../src/lib/api';
import { API_URL } from '../../../src/lib/config';
import { inr } from '../../../src/lib/format';
import { colors, spacing } from '../../../src/theme/tokens';

type Status =
  | 'draft'
  | 'quoted'
  | 'awaiting_payment'
  | 'paid'
  | 'pending_supplier'
  | 'confirmed'
  | 'rejected'
  | 'expired'
  | 'failed'
  | 'refunded';
interface EditData {
  edit: {
    id: string;
    status: Status;
    mode: string;
    item: string;
    diffPaise: number | null;
    ticketId: string | null;
  };
  booking: { id: string; title: string; supplierName: string | null } | null;
  card: Extract<UiCard, { type: 'price_card' }> | null;
  canAct: boolean;
  expertName: string | null;
}
interface Order {
  id: string;
  amountPaise: number;
  provider: 'mock' | 'razorpay';
}
interface RequoteRes extends EditData {
  changed: boolean;
  previousNewPricePaise: number | null;
  order: Order | null;
}

const LIVE: Status[] = ['paid', 'pending_supplier'];

/** Price Card → re-quote → payment (mock sheet or Razorpay) → pending supplier → confirmed / refunded. */
export default function EditQuote() {
  const { t } = useTranslation();
  const { editId } = useLocalSearchParams<{ editId: string }>();
  const qc = useQueryClient();
  const online = useOnline();
  const [changedFrom, setChangedFrom] = useState<number | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['edit', editId],
    queryFn: () => api<EditData>(`/api/edits/${editId}`),
    refetchInterval: (query) =>
      query.state.data && LIVE.includes(query.state.data.edit.status) ? 1500 : false,
  });

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['edit', editId] });
    await qc.invalidateQueries({ queryKey: ['pack'] });
    await qc.invalidateQueries({ queryKey: ['timeline'] });
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('common.errorBody'));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = () =>
    run(async () => {
      const r = await api<RequoteRes>(`/api/edits/${editId}/requote`, { method: 'POST', body: {} });
      if (r.changed) {
        setChangedFrom(r.previousNewPricePaise);
        qc.setQueryData(['edit', editId], (old: EditData | undefined) => (old ? { ...old, ...r } : old));
        return;
      }
      setChangedFrom(null);
      if (r.order) {
        if (r.order.provider === 'razorpay') {
          await WebBrowser.openBrowserAsync(`${API_URL}/pay/${editId}`);
          await refresh();
        } else {
          setOrder(r.order);
        }
        return;
      }
      await api(`/api/edits/${editId}/confirm`, { method: 'POST', body: {} });
      await refresh();
    });

  const payTest = (status: 'success' | 'failed') =>
    run(async () => {
      const o = order!;
      setOrder(null);
      await api(`/api/edits/${editId}/pay`, { body: { payment: { orderId: o.id, status } } });
      await refresh();
    });

  const keep = () =>
    run(async () => {
      await api(`/api/edits/${editId}/cancel`, { method: 'POST', body: {} });
      router.back();
    });

  if (q.isLoading) return <LoadingScreen />;
  if (!q.data) return <ErrorState offline={!online} onRetry={() => q.refetch()} />;
  const { edit, card, booking, canAct } = q.data;
  const supplier = booking?.supplierName ?? t('edit.theSupplier');

  return (
    <>
      <Stack.Screen options={{ title: t('edit.priceTitle') }} />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.bg }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
      >
        {edit.status === 'draft' ? (
          <Card tone="avni">
            <T variant="heading">
              {t('edit.requested', { expert: q.data.expertName ?? t('edit.yourExpert') })}
            </T>
            <T>{t('edit.agentLedBody')}</T>
          </Card>
        ) : null}

        {card && ['quoted', 'awaiting_payment', 'expired'].includes(edit.status) ? (
          <>
            {edit.status === 'expired' ? (
              <Card tone="warning">
                <T>{t('edit.expired')}</T>
              </Card>
            ) : null}
            <PriceCard
              quote={card}
              priceChangedFrom={changedFrom}
              loading={busy}
              onConfirm={canAct && online ? onConfirm : undefined}
              onKeep={canAct ? keep : undefined}
            />
            {!canAct ? (
              <T variant="label" color={colors.inkMuted}>
                {t('edit.leadOnlyPay')}
              </T>
            ) : null}
          </>
        ) : null}

        {LIVE.includes(edit.status) ? (
          <Card
            testID="edit-pending"
            style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}
          >
            <ActivityIndicator color={colors.primary} />
            <T variant="heading" style={{ textAlign: 'center' }}>
              {t('edit.pendingSupplier', { supplier })}
            </T>
            <T color={colors.inkMuted} style={{ textAlign: 'center' }}>
              {t('edit.pendingPromise')}
            </T>
          </Card>
        ) : null}

        {edit.status === 'confirmed' ? (
          <Card testID="edit-confirmed" tone="success" style={{ gap: spacing.sm }}>
            <T variant="heading">{t('edit.confirmed')}</T>
            <T>{edit.item}</T>
            {(edit.diffPaise ?? 0) < 0 ? (
              <T>{t('edit.refundNote', { amount: inr(-(edit.diffPaise ?? 0)) })}</T>
            ) : null}
          </Card>
        ) : null}

        {edit.status === 'failed' || edit.status === 'refunded' ? (
          <Card testID="edit-failed" tone="danger" style={{ gap: spacing.sm }}>
            <T variant="heading">{t('edit.failedTitle')}</T>
            <T>{edit.status === 'refunded' ? t('edit.failed') : t('edit.failedNoCharge')}</T>
            {edit.ticketId ? (
              <PrimaryButton
                title={t('help.talkNow')}
                onPress={() => router.push(`/help/ticket/${edit.ticketId}`)}
              />
            ) : null}
          </Card>
        ) : null}

        {edit.status === 'rejected' ? (
          <Card>
            <T>{t('edit.kept')}</T>
          </Card>
        ) : null}

        {error ? <T color={colors.danger}>{error}</T> : null}

        {['confirmed', 'failed', 'refunded', 'rejected'].includes(edit.status) ? (
          <SecondaryButton
            title={t('edit.backToPlan')}
            onPress={() =>
              booking ? router.replace(`/(tabs)/plan/${booking.id}`) : router.replace('/(tabs)/plan')
            }
          />
        ) : null}
      </ScrollView>

      <Modal visible={!!order} transparent animationType="slide" onRequestClose={() => setOrder(null)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }}>
          <View
            testID="mock-payment-sheet"
            style={{
              backgroundColor: colors.surface,
              padding: spacing.xl,
              gap: spacing.md,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
            }}
          >
            <T variant="title">{t('edit.payTitle')}</T>
            <Row style={{ justifyContent: 'space-between' }}>
              <T>{edit.item}</T>
              <T variant="number">{order ? inr(order.amountPaise) : ''}</T>
            </Row>
            <T variant="label" color={colors.inkMuted}>
              {t('edit.payBody')}
            </T>
            <PrimaryButton
              testID="pay-success"
              title={t('edit.paySuccess')}
              onPress={() => payTest('success')}
            />
            <SecondaryButton testID="pay-fail" title={t('edit.payFail')} onPress={() => payTest('failed')} />
          </View>
        </View>
      </Modal>
    </>
  );
}
