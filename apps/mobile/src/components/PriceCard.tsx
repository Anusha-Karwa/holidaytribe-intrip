import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { inr } from '../lib/format';
import { colors, spacing } from '../theme/tokens';
import { Card, Divider, PrimaryButton, Row, SecondaryButton, T } from './ui';
import { formatINRDiff } from '@ht/shared';

export interface PriceQuote {
  item: string;
  oldPricePaise: number;
  newPricePaise: number;
  diffPaise: number;
  inclusions?: string[];
  terms?: string | null;
  expiresAt?: string | null;
}

/** BUILD_SPEC §9 Price Card: old total, new total, difference in bold, taxes included, one clear action. */
export function PriceCard({
  quote,
  onConfirm,
  onKeep,
  loading,
  compact,
  priceChangedFrom,
}: {
  quote: PriceQuote;
  onConfirm?: () => void;
  onKeep?: () => void;
  loading?: boolean;
  compact?: boolean;
  priceChangedFrom?: number | null;
}) {
  const { t } = useTranslation();
  const d = quote.diffPaise;
  const mins = quote.expiresAt
    ? Math.max(0, Math.round((new Date(quote.expiresAt).getTime() - Date.now()) / 60000))
    : null;
  const confirmTitle =
    d > 0
      ? t('edit.confirmPay', { amount: inr(d) })
      : d < 0
        ? t('edit.confirmRefund', { amount: inr(-d) })
        : t('edit.confirmFree');
  return (
    <Card style={{ borderColor: colors.primary, borderWidth: 1.5 }}>
      <T variant="caption" color={colors.inkMuted}>
        {t('edit.priceTitle')}
      </T>
      <T variant="heading">{quote.item}</T>
      {priceChangedFrom != null ? (
        <Card tone="warning">
          <T variant="label">
            {t('edit.priceChanged', { from: inr(priceChangedFrom), to: inr(quote.newPricePaise) })}
          </T>
        </Card>
      ) : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <T color={colors.inkMuted}>{t('edit.oldTotal')}</T>
        <T>{inr(quote.oldPricePaise)}</T>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <T color={colors.inkMuted}>{t('edit.newTotal')}</T>
        <T>{inr(quote.newPricePaise)}</T>
      </Row>
      <Divider />
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="bodyBold">{t('edit.difference')}</T>
        <T variant="number" style={{ fontWeight: '800' }} color={d < 0 ? colors.successInk : colors.ink}>
          {formatINRDiff(d)}
        </T>
      </Row>
      <T variant="caption" color={colors.inkMuted}>
        {t('edit.inclTaxes')}
      </T>
      {d < 0 ? (
        <T variant="caption" color={colors.successInk}>
          {t('edit.refundNote', { amount: inr(-d) })}
        </T>
      ) : null}
      {!compact && quote.inclusions?.length ? (
        <T variant="caption" color={colors.inkMuted}>
          {quote.inclusions.join(' · ')}
        </T>
      ) : null}
      {!compact && quote.terms ? (
        <T variant="caption" color={colors.inkMuted}>
          {quote.terms}
        </T>
      ) : null}
      {mins != null ? (
        <T variant="caption" color={colors.inkMuted}>
          {t('edit.expires', { mins })}
        </T>
      ) : null}
      {onConfirm ? (
        <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
          <PrimaryButton testID="price-confirm" title={confirmTitle} onPress={onConfirm} loading={loading} />
          {onKeep ? <SecondaryButton title={t('edit.keep')} onPress={onKeep} /> : null}
        </View>
      ) : null}
    </Card>
  );
}
