import { useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Button } from '@/components/Button';
import { canUseBackground } from '@/features/driver/locationSource';
import { useTheme } from '@/theme';

const POINTS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: 'map', text: 'Shows the customer where their order is on a live map.' },
  { icon: 'time', text: 'Keeps the arrival time accurate while you ride.' },
  { icon: 'stop-circle', text: 'Only during an active delivery. Sharing stops when you mark it delivered or cancel it.' },
];

/**
 * In-app prominent disclosure, shown before the system location prompts.
 *
 * Google Play requires this for apps that use background location: it must
 * appear during normal use, before the runtime permission, use the word
 * "location", say that it is used when the app is closed or not in use, and
 * list the features that use it. Apple asks for a clear reason in the
 * Info.plist strings (set in app.json). Both prompts follow from one tap.
 */
export default function LocationPermission() {
  const theme = useTheme();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const allow = async () => {
    setBusy(true);
    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      if (!fg.granted) {
        setBlocked(!fg.canAskAgain);
        return;
      }
      // Android 11+ and iOS both require "While using" first, then the separate upgrade to "Always".
      if (canUseBackground) await Location.requestBackgroundPermissionsAsync();
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.color.background }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={[styles.icon, { backgroundColor: theme.color.accentSoft }]}>
          <Ionicons name="location" size={34} color={theme.color.accent} />
        </View>
        <Text style={[theme.font.title, styles.center, styles.title, { color: theme.color.text }]}>Share your location during deliveries</Text>
        <Text style={[theme.font.body, styles.center, { color: theme.color.textMuted }]}>
          Waypoint collects location data to show customers your live position, keep their arrival time accurate and record the delivery
          route, even when the app is closed or not in use.
        </Text>

        <View style={[styles.list, { backgroundColor: theme.color.surface, borderColor: theme.color.border }]}>
          {POINTS.map((p) => (
            <View key={p.text} style={styles.pointRow}>
              <Ionicons name={p.icon} size={20} color={theme.color.accent} />
              <Text style={[theme.font.small, styles.point, { color: theme.color.text }]}>{p.text}</Text>
            </View>
          ))}
        </View>

        {canUseBackground ? (
          <Text style={[theme.font.small, styles.center, { color: theme.color.textMuted }]}>
            {Platform.OS === 'android'
              ? 'On the next screens, choose "While using the app", then "Allow all the time".'
              : 'On the next prompts, choose "Allow While Using App", then "Change to Always Allow".'}
          </Text>
        ) : null}
      </ScrollView>

      <View style={styles.actions}>
        {blocked ? (
          <>
            <Text style={[theme.font.small, styles.center, { color: theme.color.danger }]}>
              Location is turned off for Waypoint. Turn it on in Settings to share your position.
            </Text>
            <Button title="Open Settings" icon="settings-outline" onPress={() => void Linking.openSettings()} />
          </>
        ) : (
          <Button title="Continue" onPress={allow} loading={busy} />
        )}
        <Button title="Not now" variant="ghost" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 24, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center', alignItems: 'stretch' },
  icon: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 4 },
  title: { fontSize: 25 },
  center: { textAlign: 'center' },
  list: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 12, marginTop: 4 },
  pointRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  point: { flex: 1, fontSize: 15, lineHeight: 21 },
  actions: { paddingHorizontal: 24, paddingBottom: 8, gap: 6, maxWidth: 520, width: '100%', alignSelf: 'center' },
});
