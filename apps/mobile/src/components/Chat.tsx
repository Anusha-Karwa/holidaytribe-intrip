import { Ionicons } from '@expo/vector-icons';
import { ScrollView, View } from 'react-native';
import { colors, radius, spacing } from '../theme/tokens';
import { Pill, Row, T } from './ui';

export function AvniAvatar({ size = 32 }: { size?: number }) {
  return (
    <View
      accessibilityLabel="Avni"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.avni,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <T variant="label" color={colors.onAvni} style={{ fontWeight: '800' }}>
        A
      </T>
    </View>
  );
}

export function AvniBubble({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <Row style={{ alignItems: 'flex-end', maxWidth: '90%' }}>
      <AvniAvatar size={28} />
      <View
        style={{
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          borderBottomLeftRadius: 4,
          padding: spacing.md,
          borderWidth: 1,
          borderColor: colors.border,
          flexShrink: 1,
          gap: 6,
        }}
      >
        {label ? (
          <T variant="caption" color={colors.inkMuted}>
            {label}
          </T>
        ) : null}
        {children}
      </View>
    </Row>
  );
}

export function TeamBubble({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <Row style={{ alignItems: 'flex-end', maxWidth: '90%' }}>
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          backgroundColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="people" size={16} color="#fff" />
      </View>
      <View
        style={{
          backgroundColor: '#E8EEF4',
          borderRadius: radius.lg,
          borderBottomLeftRadius: 4,
          padding: spacing.md,
          flexShrink: 1,
          gap: 4,
        }}
      >
        <T variant="caption" color={colors.primary} style={{ fontWeight: '700' }}>
          {label}
        </T>
        {children}
      </View>
    </Row>
  );
}

export function UserBubble({ text, pending }: { text: string; pending?: boolean }) {
  return (
    <View
      style={{
        alignSelf: 'flex-end',
        maxWidth: '85%',
        backgroundColor: colors.primary,
        borderRadius: radius.lg,
        borderBottomRightRadius: 4,
        padding: spacing.md,
        opacity: pending ? 0.6 : 1,
      }}
    >
      <T color={colors.primaryText}>{text}</T>
    </View>
  );
}

export function QuickChips({
  chips,
  onPick,
}: {
  chips: { key: string; label: string }[];
  onPick: (key: string, label: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}
      keyboardShouldPersistTaps="handled"
    >
      {chips.map((c) => (
        <Pill key={c.key} testID={`chip-${c.key}`} label={c.label} onPress={() => onPick(c.key, c.label)} />
      ))}
    </ScrollView>
  );
}

export function ToolChip({ label }: { label: string }) {
  return (
    <Row
      style={{
        alignSelf: 'flex-start',
        backgroundColor: colors.avniSoft,
        borderRadius: radius.pill,
        paddingHorizontal: 10,
        paddingVertical: 4,
        marginLeft: 36,
      }}
    >
      <Ionicons name="sync" size={12} color={colors.avni} />
      <T variant="caption" color={colors.avniInk}>
        {label}
      </T>
    </Row>
  );
}
