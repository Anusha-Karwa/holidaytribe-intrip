import type { TextStyle } from 'react-native';
import { colors, radius, spacing, type } from './tokens';

export const inputStyle: TextStyle = {
  minHeight: 52,
  borderWidth: 1.5,
  borderColor: colors.border,
  borderRadius: radius.md,
  paddingHorizontal: spacing.md,
  fontSize: type.body,
  color: colors.ink,
  backgroundColor: colors.surface,
};
