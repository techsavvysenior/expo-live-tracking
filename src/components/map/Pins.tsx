import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { SignalQuality } from '@/lib/tracking/fixes';
import { useTheme } from '@/theme';

export function PlacePin({ kind }: { kind: 'pickup' | 'dropoff' }) {
  const theme = useTheme();
  const bg = kind === 'pickup' ? theme.color.text : theme.color.accent;
  return (
    <View style={styles.pinWrap} accessibilityLabel={kind === 'pickup' ? 'Pickup' : 'Drop-off'}>
      <View style={[styles.pin, { backgroundColor: bg, borderColor: theme.color.surface }]}>
        <Ionicons name={kind === 'pickup' ? 'storefront' : 'home'} size={14} color={theme.color.surface} />
      </View>
      <View style={[styles.stem, { backgroundColor: bg }]} />
    </View>
  );
}

/** Courier marker. Rotates with the heading, and fades with a pulse ring when the signal is stale. */
export function CourierPin({ heading, signal }: { heading: number | null; signal: SignalQuality }) {
  const theme = useTheme();
  const faded = signal !== 'live';
  return (
    <View style={styles.courierWrap} accessibilityLabel="Courier">
      <View style={[styles.halo, { backgroundColor: theme.color.accent, opacity: faded ? 0.12 : 0.22 }]} />
      <View
        style={[
          styles.courier,
          { backgroundColor: faded ? theme.color.textFaint : theme.color.accent, borderColor: theme.color.surface },
        ]}
      >
        <Ionicons name="bicycle" size={16} color="#fff" />
      </View>
      {heading !== null && !faded ? (
        <View style={[styles.arrowWrap, { transform: [{ rotate: `${heading}deg` }] }]} pointerEvents="none">
          <View style={[styles.arrow, { borderBottomColor: theme.color.accent }]} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pinWrap: { alignItems: 'center' },
  pin: { width: 30, height: 30, borderRadius: 15, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  stem: { width: 3, height: 8, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
  courierWrap: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 56, height: 56, borderRadius: 28 },
  courier: { width: 34, height: 34, borderRadius: 17, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  arrowWrap: { position: 'absolute', width: 64, height: 64, alignItems: 'center' },
  arrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: 0,
  },
});
