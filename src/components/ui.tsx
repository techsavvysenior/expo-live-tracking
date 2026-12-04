import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme';

/** Floating card used for the bottom panels over the map. */
export function Sheet({ children, style, onHeight }: { children: ReactNode; style?: ViewStyle; onHeight?: (h: number) => void }) {
  const theme = useTheme();
  return (
    <View
      onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)}
      style={[
        styles.sheet,
        {
          backgroundColor: theme.color.surface,
          borderColor: theme.color.border,
          shadowColor: theme.dark ? '#000' : '#1B2340',
        },
        style,
      ]}
    >
      <View style={[styles.grabber, { backgroundColor: theme.color.border }]} />
      {children}
    </View>
  );
}

export function Chip({
  icon,
  label,
  tone = 'neutral',
  pulse,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
  pulse?: boolean;
}) {
  const theme = useTheme();
  const fg = { neutral: theme.color.textMuted, good: theme.color.success, warn: theme.color.warning, bad: theme.color.danger }[tone];
  return (
    <View
      style={[styles.chip, { backgroundColor: theme.color.surface, borderColor: theme.color.border }]}
      accessibilityRole="text"
      accessibilityLabel={label}
    >
      {pulse ? <View style={[styles.dot, { backgroundColor: fg }]} /> : icon ? <Ionicons name={icon} size={13} color={fg} /> : null}
      <Text style={[styles.chipLabel, { color: tone === 'neutral' ? theme.color.textMuted : theme.color.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function IconButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: pressed ? theme.color.accentSoft : theme.color.surface, borderColor: theme.color.border },
      ]}
    >
      <Ionicons name={icon} size={20} color={theme.color.text} />
    </Pressable>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segmented, { backgroundColor: theme.color.codeBackground }]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[styles.segment, selected && { backgroundColor: theme.color.surface, shadowColor: '#000' }, selected && styles.segmentSelected]}
          >
            <Text numberOfLines={1} style={[styles.segmentLabel, { color: selected ? theme.color.text : theme.color.textMuted }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'bad' }) {
  const theme = useTheme();
  const color = tone === 'warn' ? theme.color.warning : tone === 'bad' ? theme.color.danger : theme.color.text;
  return (
    <View style={[styles.stat, { backgroundColor: theme.color.background, borderColor: theme.color.border }]}>
      <Text style={[styles.statValue, { color }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[theme.font.small, { color: theme.color.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 18,
    shadowOpacity: 0.14,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  grabber: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
    maxWidth: 260,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipLabel: { fontSize: 13, fontWeight: '600' },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segmentSelected: { shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  segmentLabel: { fontSize: 14, fontWeight: '600' },
  stat: { flex: 1, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  statValue: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
