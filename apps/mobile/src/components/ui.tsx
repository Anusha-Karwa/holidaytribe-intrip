import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing, TOUCH, type } from '../theme/tokens';

export type IconName = ComponentProps<typeof Ionicons>['name'];

// ── Text
export function T({
  children,
  style,
  variant = 'body',
  color,
  numberOfLines,
  accessibilityRole,
  testID,
}: {
  children: ReactNode;
  testID?: string;
  style?: StyleProp<TextStyle>;
  variant?: keyof typeof type | 'bodyBold';
  color?: string;
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text';
}) {
  const size = variant === 'bodyBold' ? type.body : type[variant];
  const weight: TextStyle['fontWeight'] =
    variant === 'display' || variant === 'title'
      ? '700'
      : variant === 'heading' || variant === 'bodyBold' || variant === 'number'
        ? '600'
        : '400';
  return (
    <Text
      testID={testID}
      accessibilityRole={
        accessibilityRole ?? (variant === 'display' || variant === 'title' ? 'header' : undefined)
      }
      numberOfLines={numberOfLines}
      style={[
        {
          fontSize: size,
          lineHeight: Math.round(size * 1.35),
          color: color ?? colors.ink,
          fontWeight: weight,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

// ── Layout
export function Screen({
  children,
  scroll = true,
  padded = true,
  edges,
  refreshControl,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
  refreshControl?: ComponentProps<typeof ScrollView>['refreshControl'];
  style?: StyleProp<ViewStyle>;
}) {
  const inner = padded ? { padding: spacing.lg, gap: spacing.lg } : undefined;
  return (
    <SafeAreaView edges={edges ?? ['top']} style={[styles.screen, style]}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[inner, { paddingBottom: 120 }]}
          refreshControl={refreshControl}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  tone,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  tone?: 'avni' | 'success' | 'warning' | 'danger';
  testID?: string;
}) {
  const bg = tone
    ? {
        avni: colors.avniSoft,
        success: colors.successSoft,
        warning: colors.warningSoft,
        danger: colors.dangerSoft,
      }[tone]
    : colors.surface;
  const body = (
    <View testID={onPress ? undefined : testID} style={[styles.card, { backgroundColor: bg }, style]}>
      {children}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      {body}
    </Pressable>
  );
}

export function Row({
  children,
  style,
  gap = spacing.sm,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginTop: spacing.sm }}>
      <T variant="heading" accessibilityRole="header">
        {title}
      </T>
      {action}
    </Row>
  );
}

// ── Status
type ChipKind = 'confirmed' | 'pending' | 'changed' | 'cancelled' | 'actionNeeded' | 'savedOffline';
const CHIP: Record<ChipKind, { bg: string; fg: string; icon: IconName }> = {
  confirmed: { bg: colors.successSoft, fg: colors.success, icon: 'checkmark-circle' },
  pending: { bg: colors.warningSoft, fg: colors.warning, icon: 'time' },
  changed: { bg: colors.warningSoft, fg: colors.warning, icon: 'swap-horizontal' },
  cancelled: { bg: colors.border, fg: colors.inkMuted, icon: 'close-circle' },
  actionNeeded: { bg: colors.dangerSoft, fg: colors.danger, icon: 'alert-circle' },
  savedOffline: { bg: '#EEF1F4', fg: colors.offline, icon: 'cloud-done' },
};
export function StatusChip({ kind, label }: { kind: ChipKind; label?: string }) {
  const { t } = useTranslation();
  const c = CHIP[kind];
  return (
    <View style={[styles.chip, { backgroundColor: c.bg }]} accessibilityLabel={label ?? t(`status.${kind}`)}>
      <Ionicons name={c.icon} size={14} color={c.fg} />
      <Text style={{ color: c.fg, fontSize: type.caption, fontWeight: '600' }}>
        {label ?? t(`status.${kind}`)}
      </Text>
    </View>
  );
}

// ── Buttons
export function PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
  icon,
  tone = 'primary',
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  tone?: 'primary' | 'danger' | 'avni';
  testID?: string;
}) {
  const bg = tone === 'danger' ? colors.danger : tone === 'avni' ? colors.avni : colors.primary;
  const fg = tone === 'avni' ? colors.onAvni : colors.primaryText;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : icon ? (
        <Ionicons name={icon} size={20} color={fg} />
      ) : null}
      <Text style={[styles.btnText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function SecondaryButton({
  title,
  onPress,
  icon,
  disabled,
  testID,
  color = colors.primary,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  disabled?: boolean;
  testID?: string;
  color?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        styles.btnSecondary,
        { borderColor: color, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={20} color={color} /> : null}
      <Text style={[styles.btnText, { color }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color = colors.primary,
  size = 24,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.iconBtn, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}

export function Pill({
  label,
  selected,
  onPress,
  icon,
  testID,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      style={[styles.pill, selected && { backgroundColor: colors.primary, borderColor: colors.primary }]}
    >
      {icon ? (
        <Ionicons name={icon} size={16} color={selected ? colors.primaryText : colors.primary} />
      ) : null}
      <Text
        style={{
          color: selected ? colors.primaryText : colors.primary,
          fontSize: type.label,
          fontWeight: '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ── States
export function EmptyState({
  icon = 'leaf-outline',
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <View style={{ alignItems: 'center', padding: spacing.xl, gap: spacing.sm }}>
      <Ionicons name={icon} size={40} color={colors.inkMuted} />
      <T variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </T>
      {body ? (
        <T color={colors.inkMuted} style={{ textAlign: 'center' }}>
          {body}
        </T>
      ) : null}
      {action}
    </View>
  );
}

export function ErrorState({ onRetry, offline }: { onRetry?: () => void; offline?: boolean }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={offline ? 'cloud-offline-outline' : 'alert-circle-outline'}
      title={t('common.errorTitle')}
      body={offline ? t('common.offlineExplain') : t('common.errorBody')}
      action={onRetry ? <SecondaryButton title={t('common.retry')} onPress={onRetry} icon="refresh" /> : null}
    />
  );
}

export function Skeleton({ height = 80, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  const o = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(o, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [o]);
  return (
    <Animated.View
      accessibilityLabel="Loading"
      style={[{ height, borderRadius: radius.lg, backgroundColor: colors.border, opacity: o }, style]}
    />
  );
}

export function LoadingScreen() {
  return (
    <Screen>
      <Skeleton height={120} />
      <Skeleton height={180} />
      <Skeleton height={90} />
    </Screen>
  );
}

export function Divider() {
  return (
    <View
      style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.sm }}
    />
  );
}

export function KeyValue({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  if (!value) return null;
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 4 }}>
      <T variant="label" color={colors.inkMuted} style={{ flex: 1 }}>
        {label}
      </T>
      <T
        variant="label"
        style={[
          { flex: 2, textAlign: 'right', fontWeight: '600' },
          mono && { fontVariant: ['tabular-nums'] },
        ]}
      >
        {value}
      </T>
    </Row>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  card: {
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  btn: {
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  btnSecondary: { backgroundColor: 'transparent', borderWidth: 1.5 },
  btnText: { color: colors.primaryText, fontSize: type.body, fontWeight: '700' },
  iconBtn: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  pill: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
});
