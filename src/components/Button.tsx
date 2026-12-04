import { ActivityIndicator, Pressable, StyleSheet, Text, type PressableProps, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme';

interface Props extends Omit<PressableProps, 'style'> {
  title: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  compact?: boolean;
  style?: ViewStyle;
}

export function Button({ title, variant = 'primary', icon, loading, compact, style, disabled, ...rest }: Props) {
  const theme = useTheme();
  const palette = {
    primary: { bg: theme.color.accent, pressed: theme.color.accentPressed, fg: theme.color.onAccent, border: 'transparent' },
    secondary: { bg: theme.color.surface, pressed: theme.color.accentSoft, fg: theme.color.text, border: theme.color.border },
    ghost: { bg: 'transparent', pressed: theme.color.accentSoft, fg: theme.color.accent, border: 'transparent' },
    danger: { bg: theme.color.dangerSoft, pressed: theme.color.dangerSoft, fg: theme.color.danger, border: 'transparent' },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        { backgroundColor: pressed ? palette.pressed : palette.bg, borderColor: palette.border, opacity: disabled ? 0.5 : 1 },
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={compact ? 15 : 18} color={palette.fg} /> : null}
          <Text numberOfLines={1} style={[styles.label, compact && styles.labelCompact, { color: palette.fg }]}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  compact: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10 },
  label: { fontSize: 16, fontWeight: '600' },
  labelCompact: { fontSize: 14 },
});
