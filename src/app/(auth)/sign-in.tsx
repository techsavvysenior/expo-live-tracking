import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Button } from '@/components/Button';
import { getSupabase } from '@/lib/supabase';
import { useTheme } from '@/theme';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Passwordless sign-in with a 6-digit email code. Codes work the same on
 * iOS, Android and web, without deep link setup for magic links.
 */
export default function SignIn() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async () => {
    if (!EMAIL.test(email.trim())) return setError('Enter a valid email address.');
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) setError(error.message);
    else setStep('code');
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError('That code did not work. Check it, or send a new one.');
  };

  const inputStyle = [theme.font.body, styles.input, { color: theme.color.text, backgroundColor: theme.color.surface, borderColor: theme.color.border }];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.color.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.body}>
        <View style={[styles.badge, { backgroundColor: theme.color.accentSoft }]}>
          <Ionicons name="navigate" size={28} color={theme.color.accent} />
        </View>
        <Text style={[theme.font.title, styles.center, { color: theme.color.text }]}>Waypoint</Text>
        <Text style={[theme.font.body, styles.center, { color: theme.color.textMuted }]}>
          {step === 'email' ? 'Sign in with your email. No password needed.' : `We sent a 6-digit code to ${email.trim()}.`}
        </Text>

        <View style={styles.form}>
          {step === 'email' ? (
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={theme.color.textFaint}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="send"
              onSubmitEditing={sendCode}
              style={inputStyle}
              accessibilityLabel="Email address"
            />
          ) : (
            <TextInput
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              placeholderTextColor={theme.color.textFaint}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              style={[inputStyle, styles.code]}
              accessibilityLabel="Six digit code"
            />
          )}

          {error ? (
            <Text style={[theme.font.small, { color: theme.color.danger }]} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}

          {step === 'email' ? (
            <Button title="Send code" onPress={sendCode} loading={busy} />
          ) : (
            <>
              <Button title="Sign in" onPress={verify} loading={busy} disabled={code.length !== 6} />
              <Button title="Use a different email" variant="ghost" onPress={() => setStep('email')} />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 10, maxWidth: 440, width: '100%', alignSelf: 'center' },
  badge: { width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 8 },
  center: { textAlign: 'center' },
  form: { gap: 12, marginTop: 20 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, paddingHorizontal: 16, minHeight: 52 },
  code: { letterSpacing: 8, fontSize: 22, textAlign: 'center' },
});
