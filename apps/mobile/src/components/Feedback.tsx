import { Pressable, Text, View } from 'react-native';
import { colors, radius, spacing, TOUCH } from '../theme/tokens';
import { Pill } from './ui';

const FACES = ['😞', '🙁', '😐', '🙂', '😍'];

export function FaceRating({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {FACES.map((f, i) => (
        <Pressable
          key={f}
          testID={`face-${i + 1}`}
          onPress={() => onChange(i + 1)}
          accessibilityRole="button"
          accessibilityLabel={`${i + 1} of 5`}
          accessibilityState={{ selected: value === i + 1 }}
          style={{
            minWidth: TOUCH + 12,
            minHeight: TOUCH + 12,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: radius.pill,
            backgroundColor: value === i + 1 ? colors.avniSoft : 'transparent',
          }}
        >
          <Text style={{ fontSize: 34 }}>{f}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function TagPicker({
  tags,
  selected,
  onToggle,
}: {
  tags: string[];
  selected: string[];
  onToggle: (t: string) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {tags.map((t) => (
        <Pill key={t} label={t} selected={selected.includes(t)} onPress={() => onToggle(t)} />
      ))}
    </View>
  );
}
