import { useState } from 'react';
import { ActivityIndicator, Platform, Share, StyleSheet, Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Button } from '@/components/Button';
import { TrackingMap } from '@/components/map/TrackingMap';
import { Chip, IconButton, Sheet } from '@/components/ui';
import { signalLabel } from '@/features/tracking/signal';
import { StatusStepper } from '@/features/tracking/StatusStepper';
import { useTripTracking } from '@/features/tracking/useTripTracking';
import { useNow } from '@/hooks/useNow';
import { formatDistance, formatEta } from '@/lib/tracking/eta';
import { signalQuality } from '@/lib/tracking/fixes';
import { isFinished, isSharingStatus, STATUS_COPY } from '@/lib/tracking/trip';
import { useTheme } from '@/theme';

export default function TrackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [sheetHeight, setSheetHeight] = useState(320);
  const { trip, status, tracker, connection, error } = useTripTracking(id);

  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: theme.color.background, paddingTop: insets.top }]}>
        <Ionicons name="cloud-offline" size={36} color={theme.color.textFaint} />
        <Text style={[theme.font.heading, { color: theme.color.text }]}>Could not load this delivery</Text>
        <Text style={[theme.font.small, styles.centerText, { color: theme.color.textMuted }]}>{error}</Text>
        <Button title="Go back" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  if (!trip || !status) {
    return (
      <View style={[styles.center, { backgroundColor: theme.color.background }]}>
        <ActivityIndicator color={theme.color.accent} />
      </View>
    );
  }

  const quality = signalQuality(tracker?.lastFix ?? null, now);
  const signal = signalLabel(quality, tracker?.lastFix.timestamp ?? null, now);
  const finished = isFinished(status);
  const copy = STATUS_COPY[status];
  const showEta = tracker && isSharingStatus(status) && status !== 'arrived';

  const share = async () => {
    const url = Linking.createURL(`/track/${trip.id}`);
    await Share.share(Platform.OS === 'ios' ? { url, message: 'Track my delivery' } : { message: `Track my delivery: ${url}` });
  };

  return (
    <View style={styles.root}>
      <TrackingMap
        route={trip.route.length ? trip.route : [trip.pickup, trip.dropoff]}
        ahead={finished ? null : (tracker?.ahead ?? null)}
        pickup={trip.pickup}
        dropoff={trip.dropoff}
        courier={finished ? null : (tracker?.position ?? null)}
        heading={tracker?.heading ?? null}
        accuracy={tracker?.accuracy ?? null}
        offRoute={tracker?.offRoute}
        signal={quality}
        bottomInset={sheetHeight + insets.bottom}
        follow
      />

      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        {!finished ? (
          connection === 'live' ? (
            <Chip label={signal.label} tone={signal.tone} pulse={signal.tone === 'good'} icon={signal.tone === 'good' ? undefined : 'cellular'} />
          ) : (
            <Chip label={connection === 'connecting' ? 'Connecting' : 'Reconnecting'} tone="warn" icon="sync" />
          )
        ) : null}
        <IconButton icon="share-outline" label="Share tracking link" onPress={share} />
      </View>

      <Sheet style={{ ...styles.sheet, bottom: insets.bottom + 12 }} onHeight={setSheetHeight}>
        <View style={styles.headline}>
          <View style={styles.flex}>
            <Text style={[theme.font.small, styles.upper, { color: theme.color.textMuted }]}>{copy.title}</Text>
            <Text style={[styles.eta, { color: theme.color.text }]} accessibilityRole="header">
              {status === 'delivered' ? 'Delivered' : status === 'arrived' ? 'Outside now' : showEta ? formatEta(tracker.etaSeconds) : '...'}
            </Text>
            <Text style={[theme.font.small, { color: theme.color.textMuted }]}>
              {showEta ? `${formatDistance(tracker.remaining)} away · ${copy.customer}` : copy.customer}
            </Text>
          </View>
          {status === 'delivered' ? (
            <View style={[styles.badge, { backgroundColor: theme.color.accentSoft }]}>
              <Ionicons name="checkmark-done" size={26} color={theme.color.accent} />
            </View>
          ) : null}
        </View>

        {tracker?.offRoute && !finished ? (
          <View style={[styles.note, { backgroundColor: theme.color.codeBackground }]}>
            <Ionicons name="git-branch" size={15} color={theme.color.textMuted} />
            <Text style={[theme.font.small, { color: theme.color.textMuted }]}>Your driver is taking a different route.</Text>
          </View>
        ) : null}

        {status !== 'cancelled' ? (
          <View style={styles.stepper}>
            <StatusStepper status={status} />
          </View>
        ) : null}

        <View style={[styles.divider, { backgroundColor: theme.color.border }]} />

        <View style={styles.driver}>
          <View style={[styles.avatar, { backgroundColor: theme.color.accentSoft }]}>
            <Text style={[styles.avatarText, { color: theme.color.accent }]}>{trip.driver.name.slice(0, 1)}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={[theme.font.heading, { color: theme.color.text }]}>{trip.driver.name}</Text>
            {trip.driver.vehicle ? <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{trip.driver.vehicle}</Text> : null}
          </View>
          <View style={styles.dropoff}>
            <Ionicons name="home" size={14} color={theme.color.textFaint} />
            <Text style={[theme.font.small, { color: theme.color.textMuted }]} numberOfLines={1}>
              {trip.dropoff.label.split(',')[0]}
            </Text>
          </View>
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  centerText: { textAlign: 'center' },
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sheet: { position: 'absolute', left: 12, right: 12, maxWidth: 560, alignSelf: 'center' },
  headline: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  upper: { textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: '600' },
  eta: { fontSize: 34, fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'], marginVertical: 2 },
  badge: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, marginTop: 12 },
  stepper: { marginTop: 18 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 16 },
  driver: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 18, fontWeight: '700' },
  dropoff: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 140 },
});
