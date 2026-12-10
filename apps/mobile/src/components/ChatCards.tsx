import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Linking, Share, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { UiCard } from '@ht/shared';
import { requestEdit } from '../features/requestEdit';
import { inr } from '../lib/format';
import { colors, spacing } from '../theme/tokens';
import { PriceCard } from './PriceCard';
import { Card, Row, SecondaryButton, StatusChip, T } from './ui';

/** Renders Avni's UI cards (booking, price, escalation, list, checklist, confirm). */
export function ChatCard({ card, onAction }: { card: UiCard; onAction?: (card: UiCard) => void }) {
  const { t } = useTranslation();
  switch (card.type) {
    case 'booking_card':
      return (
        <Card onPress={() => router.push(`/plan/${card.bookingId}`)} accessibilityLabel={card.title}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="bodyBold" style={{ flex: 1 }}>
              {card.title}
            </T>
            {card.status ? <StatusChip kind={card.status as 'confirmed'} /> : null}
          </Row>
          {card.subtitle ? (
            <T variant="label" color={colors.inkMuted}>
              {card.subtitle}
            </T>
          ) : null}
        </Card>
      );
    case 'price_card':
      return (
        <PriceCard
          compact
          quote={card}
          onConfirm={() => router.push({ pathname: '/edit/quote/[editId]', params: { editId: card.editId } })}
        />
      );
    case 'escalation_card':
      return (
        <Card tone="avni" style={{ gap: spacing.sm }}>
          <Row>
            <Ionicons name="people" size={20} color={colors.primary} />
            <T variant="bodyBold" style={{ flex: 1 }}>
              {card.agentName
                ? t('avni.agentJoined', { name: card.agentName })
                : t('avni.waitingHuman', {
                    mins:
                      card.slaMinutes != null
                        ? card.slaMinutes < 2
                          ? '1 min'
                          : `${card.slaMinutes} min`
                        : '2 h',
                  })}
            </T>
          </Row>
          <SecondaryButton
            testID="open-ticket"
            title={t('avni.openTicket')}
            icon="chatbubbles"
            onPress={() => router.push(`/help/ticket/${card.ticketId}`)}
          />
        </Card>
      );
    case 'list_card':
      return (
        <Card style={{ gap: spacing.sm }}>
          <T variant="bodyBold">{card.title}</T>
          {card.items.map((i, idx) => (
            <View key={`${i.title}-${idx}`} style={{ gap: 2 }}>
              <T>
                {i.title}
                {i.pricePaise ? ` · ${inr(i.pricePaise)}` : ''}
              </T>
              {i.subtitle ? (
                <T variant="label" color={colors.inkMuted}>
                  {i.subtitle}
                </T>
              ) : null}
              {i.url ? (
                <SecondaryButton
                  title={t('common.openMaps')}
                  icon="map"
                  onPress={() => Linking.openURL(i.url!)}
                />
              ) : null}
            </View>
          ))}
        </Card>
      );
    case 'checklist_card':
      return (
        <Card style={{ gap: 6 }}>
          <T variant="bodyBold">{card.title}</T>
          {card.items.map((i) => (
            <Row key={i.label}>
              <Ionicons
                name={i.done ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={i.done ? colors.success : colors.inkMuted}
              />
              <T style={{ flex: 1 }}>{i.label}</T>
            </Row>
          ))}
        </Card>
      );
    case 'confirm_card':
      return (
        <Card tone="avni" style={{ gap: spacing.sm }}>
          <T variant="bodyBold">{card.title}</T>
          <T>{card.body}</T>
          <SecondaryButton
            testID={`card-action-${card.action.kind}`}
            title={card.action.label}
            onPress={() => {
              if (onAction) return onAction(card);
              const p = card.action.payload ?? {};
              if (card.action.kind === 'request_edit' && typeof p.kind === 'string')
                void requestEdit({ kind: p.kind, payload: p.payload as Record<string, unknown> | undefined });
              else if (card.action.kind === 'open_url' && typeof p.path === 'string')
                router.push(p.path as never);
              else if (card.action.kind === 'share_referral' && typeof p.url === 'string')
                void Share.share({ message: t('circle.shareMessage', { destination: '', url: p.url }) });
            }}
          />
        </Card>
      );
    default:
      return null;
  }
}
