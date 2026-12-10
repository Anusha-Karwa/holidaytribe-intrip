import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import { colors, radius, type } from '../theme/tokens';

/** SOS: press and hold for `ms` (1.5 s) with haptics and a progress bar. */
export function LongPressButton({
  label,
  hint,
  onComplete,
  ms = 1500,
  testID,
}: {
  label: string;
  hint: string;
  onComplete: () => void;
  ms?: number;
  testID?: string;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const [holding, setHolding] = useState(false);
  const anim = useRef<Animated.CompositeAnimation | null>(null);
  const haptic = (s: Haptics.ImpactFeedbackStyle) =>
    Platform.OS !== 'web' && void Haptics.impactAsync(s).catch(() => {});
  const start = () => {
    setHolding(true);
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    anim.current = Animated.timing(progress, {
      toValue: 1,
      duration: ms,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.current.start(({ finished }) => {
      setHolding(false);
      if (finished) {
        if (Platform.OS !== 'web')
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        progress.setValue(0);
        onComplete();
      }
    });
  };
  const stop = () => {
    anim.current?.stop();
    setHolding(false);
    Animated.timing(progress, { toValue: 0, duration: 150, useNativeDriver: false }).start();
  };
  return (
    <Pressable
      testID={testID}
      onPressIn={start}
      onPressOut={stop}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => onComplete()}
      style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.danger, minHeight: 64 }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          backgroundColor: '#8E2A20',
          width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          paddingVertical: 14,
        }}
      >
        <Ionicons name="warning" size={24} color="#fff" />
        <View>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: type.heading }}>{label}</Text>
          <Text style={{ color: '#fff', fontSize: type.caption }}>{holding ? '…' : hint}</Text>
        </View>
      </View>
    </Pressable>
  );
}
