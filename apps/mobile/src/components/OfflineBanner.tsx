import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useOnline } from '../hooks/useOnline';
import { colors, spacing } from '../theme/tokens';
import { T } from './ui';

export function OfflineBanner({ chat }: { chat?: boolean }) {
  const online = useOnline();
  const { t } = useTranslation();
  if (online) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{
        backgroundColor: colors.offline,
        padding: spacing.md,
        flexDirection: 'row',
        gap: spacing.sm,
        alignItems: 'center',
      }}
    >
      <Ionicons name="cloud-offline" size={18} color="#fff" />
      <T variant="label" color="#fff" style={{ flex: 1 }}>
        {chat ? t('offline.bannerChat') : t('offline.banner')}
      </T>
    </View>
  );
}
