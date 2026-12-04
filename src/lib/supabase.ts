import 'react-native-url-polyfill/auto';
import 'expo-sqlite/localStorage/install';
import { AppState, Platform } from 'react-native';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { config } from './config';

let client: SupabaseClient | null = null;

/**
 * Lazily created so demo mode never touches Supabase.
 * Session storage follows the current Supabase Expo quickstart
 * (expo-sqlite's localStorage), and tokens refresh only while the app is
 * in the foreground.
 */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  client = createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      storage: localStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });

  if (Platform.OS !== 'web') {
    AppState.addEventListener('change', (state) => {
      if (state === 'active') client?.auth.startAutoRefresh();
      else client?.auth.stopAutoRefresh();
    });
  }
  return client;
}
