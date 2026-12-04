import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { STEPS, stepIndex, type TripStatus } from '@/lib/tracking/trip';
import { useTheme } from '@/theme';

/** Four-step progress: Pickup, On the way, Arrived, Delivered. */
export function StatusStepper({ status }: { status: TripStatus }) {
  const theme = useTheme();
  const current = stepIndex(status);
  return (
    <View
      style={styles.row}
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${Math.max(current, 0) + 1} of ${STEPS.length}, ${STEPS[Math.max(current, 0)]!.label}`}
    >
      {STEPS.map((step, i) => {
        const done = i < current || status === 'delivered';
        const active = i === current && status !== 'delivered';
        const color = done || active ? theme.color.accent : theme.color.border;
        return (
          <View key={step.status} style={styles.step}>
            <View style={styles.track}>
              <View style={[styles.line, { backgroundColor: i === 0 ? 'transparent' : i <= current ? theme.color.accent : theme.color.border }]} />
              <View
                style={[
                  styles.node,
                  { borderColor: color, backgroundColor: done ? theme.color.accent : theme.color.surface },
                  active && { borderWidth: 3 },
                ]}
              >
                {done ? <Ionicons name="checkmark" size={11} color={theme.color.onAccent} /> : null}
              </View>
              <View
                style={[
                  styles.line,
                  { backgroundColor: i === STEPS.length - 1 ? 'transparent' : i < current ? theme.color.accent : theme.color.border },
                ]}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[styles.label, { color: active ? theme.color.text : done ? theme.color.textMuted : theme.color.textFaint }, active && styles.bold]}
            >
              {step.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  track: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  line: { flex: 1, height: 3, borderRadius: 2 },
  node: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12 },
  bold: { fontWeight: '700' },
});
