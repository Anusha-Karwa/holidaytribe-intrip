import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { create } from 'zustand';
import { colors, radius, spacing } from '../theme/tokens';

const useToastStore = create<{ msg: string | null; show(m: string): void; hide(): void }>((set) => ({
  msg: null,
  show: (msg) => set({ msg }),
  hide: () => set({ msg: null }),
}));
export const toast = (m: string) => useToastStore.getState().show(m);

export function ToastHost() {
  const { msg, hide } = useToastStore();
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(hide, 3000);
    return () => clearTimeout(id);
  }, [msg, hide]);
  if (!msg) return null;
  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={{
        position: 'absolute',
        left: spacing.lg,
        right: spacing.lg,
        bottom: 110,
        backgroundColor: colors.ink,
        borderRadius: radius.md,
        padding: spacing.md,
      }}
    >
      <Text style={{ color: '#fff', fontSize: 15, textAlign: 'center' }}>{msg}</Text>
    </View>
  );
}
