import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { isDemo } from '@/lib/config';
import { SAMPLE_TRIP } from '@/lib/demo/sampleTrip';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function RoleCard({
  icon,
  title,
  body,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={body}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? theme.color.accentSoft : theme.color.surface,
          borderColor: theme.color.border,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <View style={[styles.cardIcon, { backgroundColor: theme.color.accentSoft }]}>
        <Ionicons name={icon} size={24} color={theme.color.accent} />
      </View>
      <View style={styles.cardText}>
        <Text style={[theme.font.heading, { color: theme.color.text }]}>{title}</Text>
        <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={theme.color.textFaint} />
    </Pressable>
  );
}

export default function Home() {
  const theme = useTheme();
  const router = useRouter();
  const { email, signOut } = useSession();
  const [tripId, setTripId] = useState('');
  const id = isDemo ? SAMPLE_TRIP.id : tripId.trim();
  const valid = isDemo || UUID.test(id);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.color.background }]}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.brandRow}>
          <View style={[styles.logo, { backgroundColor: theme.color.accent }]}>
            <Ionicons name="navigate" size={20} color={theme.color.onAccent} />
          </View>
          <Text style={[styles.brand, { color: theme.color.text }]}>Waypoint</Text>
        </View>

        <Text style={[theme.font.title, { color: theme.color.text }]}>Live delivery tracking</Text>
        <Text style={[theme.font.body, { color: theme.color.textMuted }]}>
          Follow an order on the map with a calm, honest ETA, or share your location as the driver.
        </Text>

        {isDemo ? (
          <View style={[styles.banner, { backgroundColor: theme.color.accentSoft }]}>
            <Ionicons name="flask" size={18} color={theme.color.accent} />
            <Text style={[theme.font.small, styles.bannerText, { color: theme.color.text }]}>
              Demo mode. A simulated courier rides a sample route through Midtown Manhattan. Add Supabase keys to go live.
            </Text>
          </View>
        ) : (
          <TextInput
            value={tripId}
            onChangeText={setTripId}
            placeholder="Trip ID"
            placeholderTextColor={theme.color.textFaint}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Trip ID"
            style={[theme.font.body, styles.input, { color: theme.color.text, backgroundColor: theme.color.surface, borderColor: theme.color.border }]}
          />
        )}

        <View style={styles.cards}>
          <RoleCard
            icon="map"
            title="Track an order"
            body="Customer view: live map, ETA and delivery progress."
            disabled={!valid}
            onPress={() => router.push({ pathname: '/track/[id]', params: { id } })}
          />
          <RoleCard
            icon="bicycle"
            title="Deliver an order"
            body="Driver view: status updates and background location sharing."
            disabled={!valid}
            onPress={() => router.push({ pathname: '/drive/[id]', params: { id } })}
          />
        </View>

        {!isDemo ? (
          <Pressable onPress={signOut} accessibilityRole="button" style={styles.signOut}>
            <Text style={[theme.font.small, { color: theme.color.textMuted }]}>
              Signed in as {email}. <Text style={{ color: theme.color.accent }}>Sign out</Text>
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 24, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  logo: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  banner: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 14, alignItems: 'flex-start', marginTop: 6 },
  bannerText: { flex: 1 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, paddingHorizontal: 16, minHeight: 52, marginTop: 6 },
  cards: { gap: 12, marginTop: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
  cardIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cardText: { flex: 1, gap: 2 },
  signOut: { marginTop: 18, alignSelf: 'center' },
});
