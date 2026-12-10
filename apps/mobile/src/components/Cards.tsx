import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { inr } from '../lib/format';
import { colors, spacing } from '../theme/tokens';
import { Card, PrimaryButton, Row, SecondaryButton, T } from './ui';

export interface Suggestion {
  id: string;
  title: string;
  description: string;
  pricePaisePerPerson: number;
  slotsLeft?: number | null;
  reason?: string;
}

/** Feed card (never a pop-up). Max one a day; never during support issues. */
export function SuggestionCard({
  s,
  onOpen,
  onDismiss,
}: {
  s: Suggestion;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Card>
      <Row>
        <Ionicons name="sparkles" size={18} color={colors.avni} />
        <T variant="caption" color={colors.avniInk} style={{ fontWeight: '700' }}>
          {s.reason ?? 'Avni'}
        </T>
      </Row>
      <T variant="heading">{s.title}</T>
      <T color={colors.inkMuted}>{s.description}</T>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="bodyBold">{t('suggest.perPerson', { price: inr(s.pricePaisePerPerson) })}</T>
        {s.slotsLeft != null && s.slotsLeft <= 3 ? (
          <T variant="caption" color={colors.warningInk}>
            {t('suggest.onlyLeft', { n: s.slotsLeft })}
          </T>
        ) : null}
      </Row>
      <View style={{ gap: spacing.sm }}>
        <PrimaryButton testID="suggestion-open" title={t('suggest.seeIt')} onPress={onOpen} />
        <SecondaryButton title={t('suggest.notForMe')} onPress={onDismiss} />
      </View>
    </Card>
  );
}

export function ReferralCard({
  onShare,
  onDismiss,
  title,
}: {
  onShare: () => void;
  onDismiss?: () => void;
  title?: string;
}) {
  const { t } = useTranslation();
  return (
    <Card tone="avni">
      <Row>
        <Ionicons name="gift" size={20} color={colors.avni} />
        <T variant="heading" style={{ flex: 1 }}>
          {title ?? t('circle.title')}
        </T>
      </Row>
      <T>{t('circle.card')}</T>
      <PrimaryButton
        testID="referral-share"
        tone="avni"
        title={t('circle.shareLink')}
        onPress={onShare}
        icon="share-social"
      />
      {onDismiss ? (
        <SecondaryButton title={t('suggest.notForMe')} onPress={onDismiss} color={colors.avniInk} />
      ) : null}
    </Card>
  );
}
