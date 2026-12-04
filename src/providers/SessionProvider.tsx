import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { isDemo } from '@/lib/config';
import { getSupabase } from '@/lib/supabase';

type Status = 'loading' | 'signedIn' | 'signedOut';

interface SessionValue {
  status: Status;
  email: string | null;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(isDemo ? 'signedIn' : 'loading');
  const [email, setEmail] = useState<string | null>(isDemo ? 'demo@device.local' : null);

  useEffect(() => {
    if (isDemo) return;
    const supabase = getSupabase();
    supabase.auth.getSession().then(({ data }) => {
      setStatus(data.session ? 'signedIn' : 'signedOut');
      setEmail(data.session?.user.email ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setStatus(session ? 'signedIn' : 'signedOut');
      setEmail(session?.user.email ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      email,
      signOut: async () => {
        if (!isDemo) await getSupabase().auth.signOut();
      },
    }),
    [status, email],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
