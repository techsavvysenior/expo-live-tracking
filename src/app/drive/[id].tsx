import { useCallback, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Button } from '@/components/Button';
import { TrackingMap } from '@/components/map/TrackingMap';
import { Chip, IconButton, Segmented, Sheet, Stat } from '@/components/ui';
import { isExpoGo, type SourceKind } from '@/features/driver/locationSource';
import { useDriverSession } from '@/features/driver/useDriverSession';
import { ago } from '@/features/tracking/signal';
import { useNow } from '@/hooks/useNow';
import { isDemo } from '@/lib/config';
import type { SendProfile } from '@/lib/tracking/fixes';
import { isFinished, STATUS_COPY } from '@/lib/tracking/trip';
import { useTheme } from '@/theme';

const PROFILES: { value: SendProfile; label: string; hint: string }[] = [
  { value: 'precise', label: 'Precise', hint: 'Every 2 s or 10 m. Smoothest map for the customer, highest battery use.' },
  { value: 'balanced', label: 'Balanced', hint: 'Every 5 s or 25 m. The right default for most deliveries.' },
  { value: 'batterySaver', label: 'Saver', hint: 'Every 15 s or 75 m, batched by the OS. For long shifts on low battery.' },
];

const SOURCE_COPY: Record<SourceKind, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  background: { label: 'Sharing in background', icon: 'radio' },
  foreground: { label: 'Sharing while app is open', icon: 'phone-portrait' },
  simulated: { label: 'Simulated GPS', icon: 'flask' },
};

export default function DriveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [sheetHeight, setSheetHeight] = useState(420);
  const s = useDriverSession(id);

  // Permissions can change in Settings while the app is in the background.
  const { refreshPermissions } = s;
  useFocusEffect(
    useCallback(() => {
      void refreshPermissions();
      const sub = AppState.addEventListener('change', (state) => state === 'active' && void refreshPermissions());
      return () => sub.remove();
    }, [refreshPermissions]),
  );

  if (!s.trip || !s.status) {
    return (
      <View style={[styles.center, { backgroundColor: theme.color.background }]}>
        {s.error ? <Text style={{ color: theme.color.danger }}>{s.error}</Text> : <ActivityIndicator color={theme.color.accent} />}
      </View>
    );
  }

  const { trip, status, stats } = s;
  const copy = STATUS_COPY[status];
  const finished = isFinished(status);
  const last = stats.lastAccepted;
  const profileHint = PROFILES.find((p) => p.value === s.profile)!.hint;

  const onAdvance = async () => {
    const result = await s.advance();
    if (result === 'needs-permission') router.push('/drive/permission');
  };

  return (
    <View style={styles.root}>
      <TrackingMap
        route={trip.route.length ? trip.route : [trip.pickup, trip.dropoff]}
        ahead={null}
        pickup={trip.pickup}
        dropoff={trip.dropoff}
        courier={s.source ? last : null}
        heading={last?.heading ?? null}
        accuracy={last?.accuracy ?? null}
        signal={last && now - last.timestamp < 20_000 ? 'live' : 'weak'}
        bottomInset={Math.min(sheetHeight, 460) + insets.bottom}
        follow
      />

      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        {s.source ? (
          <Chip label={SOURCE_COPY[s.source].label} icon={SOURCE_COPY[s.source].icon} tone="good" />
        ) : (
          <Chip label={finished ? 'Not sharing' : 'Location off'} icon="location-outline" />
        )}
        <View style={styles.spacer} />
      </View>

      <Sheet style={{ ...styles.sheet, bottom: insets.bottom + 12, maxHeight: '68%' }} onHeight={setSheetHeight}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
          <View>
            <Text style={[theme.font.small, styles.upper, { color: theme.color.textMuted }]}>{copy.title}</Text>
            <Text style={[styles.title, { color: theme.color.text }]} numberOfLines={1}>
              {status === 'to_pickup' || status === 'assigned' ? trip.pickup.label : trip.dropoff.label}
            </Text>
          </View>

          {copy.driverAction && s.nextStatus ? (
            <Button title={copy.driverAction} icon="arrow-forward-circle" onPress={onAdvance} loading={s.busy} />
          ) : (
            <View style={[styles.done, { backgroundColor: theme.color.accentSoft }]}>
              <Ionicons name="checkmark-circle" size={20} color={theme.color.accent} />
              <Text style={[theme.font.body, { color: theme.color.text }]}>
                {status === 'delivered' ? 'Delivered. Location sharing stopped.' : 'Delivery cancelled.'}
              </Text>
            </View>
          )}

          {s.error ? (
            <Text style={[theme.font.small, { color: theme.color.danger }]} accessibilityRole="alert">
              {s.error}
            </Text>
          ) : null}

          {s.source === 'foreground' && !isDemo ? (
            <View style={[styles.note, { backgroundColor: theme.color.codeBackground }]}>
              <Ionicons name="information-circle" size={16} color={theme.color.textMuted} />
              <Text style={[theme.font.small, styles.flex, { color: theme.color.textMuted }]}>
                {isExpoGo
                  ? 'Expo Go shares only while the app is open. Use a development build for background sharing.'
                  : 'Sharing stops if you leave the app. Allow location "Always" to keep sharing in the background.'}
              </Text>
              {!isExpoGo ? <Button title="Allow" compact variant="ghost" onPress={() => router.push('/drive/permission')} /> : null}
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={[theme.font.small, styles.upper, { color: theme.color.textMuted }]}>Update frequency</Text>
            <Segmented label="Update frequency" value={s.profile} onChange={(v) => void s.setProfile(v)} options={PROFILES} />
            <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{profileHint}</Text>
          </View>

          <View style={styles.section}>
            <Text style={[theme.font.small, styles.upper, { color: theme.color.textMuted }]}>This delivery</Text>
            <View style={styles.stats}>
              <Stat label="Fixes" value={String(stats.accepted)} />
              <Stat label="Filtered" value={String(stats.rejected)} />
              <Stat label="Queued" value={String(stats.queued)} tone={stats.queued > 20 ? 'warn' : undefined} />
              <Stat label="Sent" value={String(stats.sent)} />
            </View>
            <Text style={[theme.font.small, { color: theme.color.textMuted }]}>
              {last
                ? `Last fix ±${Math.round(last.accuracy)} m${last.speed ? ` · ${Math.round(last.speed * 2.237)} mph` : ''} · ${ago(now - last.timestamp)}`
                : 'No location yet.'}
              {stats.queued > 0 && stats.retryAt > now ? ` · Retrying in ${Math.ceil((stats.retryAt - now) / 1000)} s` : ''}
            </Text>
          </View>

          {isDemo ? (
            <View style={[styles.toggle, { borderColor: theme.color.border }]}>
              <Ionicons name="cloud-offline-outline" size={20} color={theme.color.textMuted} />
              <View style={styles.flex}>
                <Text style={[theme.font.body, { color: theme.color.text }]}>Simulate no network</Text>
                <Text style={[theme.font.small, { color: theme.color.textMuted }]}>Points wait in the offline queue, then catch up.</Text>
              </View>
              <Switch
                value={s.offline}
                onValueChange={s.setOffline}
                accessibilityLabel="Simulate no network"
                trackColor={{ true: theme.color.accent, false: theme.color.border }}
              />
            </View>
          ) : null}

          {!finished && status !== 'arrived' ? (
            <Button title="Cancel delivery" variant="danger" compact onPress={() => void s.cancel()} disabled={s.busy} />
          ) : null}
        </ScrollView>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  spacer: { width: 42 },
  sheet: { position: 'absolute', left: 12, right: 12, maxWidth: 560, alignSelf: 'center' },
  sheetBody: { gap: 16 },
  upper: { textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3, marginTop: 2 },
  done: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12 },
  section: { gap: 8 },
  stats: { flexDirection: 'row', gap: 8 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
});
