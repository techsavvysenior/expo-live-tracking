// Must load before anything renders: the OS may start the app in the background just to deliver locations.
import '@/features/driver/locationTask';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme';

function RootNavigator() {
  const theme = useTheme();
  const { status } = useSession();

  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.background }}>
        <ActivityIndicator color={theme.color.accent} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.color.background },
      }}
    >
      <Stack.Protected guard={status === 'signedIn'}>
        <Stack.Screen name="index" />
        <Stack.Screen name="track/[id]" />
        <Stack.Screen name="drive/[id]" />
        <Stack.Screen name="drive/permission" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={status !== 'signedIn'}>
        <Stack.Screen name="(auth)/sign-in" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const theme = useTheme();
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style={theme.dark ? 'light' : 'dark'} />
        <RootNavigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
