import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, radius, type } from '../theme/tokens';

/** "Help is one tap away on every screen." */
export function HelpFab({ bottom = 96 }: { bottom?: number }) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID="help-fab"
      onPress={() => router.push('/help')}
      accessibilityRole="button"
      accessibilityLabel={t('common.help')}
      style={({ pressed }) => ({
        position: 'absolute',
        right: 16,
        bottom,
        backgroundColor: colors.avni,
        borderRadius: radius.pill,
        paddingHorizontal: 18,
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        opacity: pressed ? 0.85 : 1,
        shadowColor: '#000',
        shadowOpacity: 0.18,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 5,
      })}
    >
      <Ionicons name="help-buoy" size={22} color={colors.onAvni} />
      <Text style={{ color: colors.onAvni, fontWeight: '700', fontSize: type.label }}>
        {t('common.help')}
      </Text>
    </Pressable>
  );
}
