/**
 * With no Supabase keys the app runs in demo mode: a simulated courier drives
 * a sample route, so the full experience works in Expo Go, a simulator or a
 * browser with zero setup. Add the keys from `.env.example` to go live.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

export const config = {
  mode: url && publishableKey ? ('supabase' as const) : ('demo' as const),
  supabaseUrl: url ?? '',
  supabasePublishableKey: publishableKey ?? '',
  /** How much faster than real time the demo courier moves. */
  demoSpeedup: 6,
};

export const isDemo = config.mode === 'demo';
