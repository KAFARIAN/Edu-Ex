import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { request } from './api';
import { openedFromReset, supabase } from './supabase';

export type Me = { email: string; name: string | null; is_admin: boolean };
type Auth = {
  ready: boolean; signedIn: boolean; me: Me | null; error: string; recovering: boolean;
  reload: () => Promise<void>; logout: () => Promise<void>; endRecovery: () => void;
};

const AuthContext = createContext<Auth>(null!);
export const useAuth = () => useContext(AuthContext);
export const OpenAccount = createContext<() => void>(() => {});

export const sameName = (me: Me | null, name: string) => !!me?.name && me.name.toLowerCase() === name.toLowerCase();

export function AuthProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null | undefined>(supabase ? undefined : null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(!supabase);
  const [recovering, setRecovering] = useState(openedFromReset);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const reload = useCallback(async () => {
    setError('');
    try {
      setMe(await request<Me>('/api/auth/me'));
    } catch (e) {
      setMe(null);
      setError((e as Error).message);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (userId === undefined) return;
    if (userId === null) { setMe(null); setError(''); setLoaded(true); return; }
    setLoaded(false);
    reload();
  }, [userId, reload]);

  const logout = useCallback(async () => { await supabase?.auth.signOut(); setRecovering(false); }, []);

  return (
    <AuthContext.Provider value={{ ready: loaded, signedIn: !!userId, me, error, recovering, reload, logout,
      endRecovery: () => setRecovering(false) }}>
      {children}
    </AuthContext.Provider>
  );
}

/** Shown in place of a form to people who still need to log in or pick a name. */
export function LoginPrompt({ to }: { to: string }) {
  const { signedIn } = useAuth();
  const open = useContext(OpenAccount);
  return (
    <button type="button" className="primary" onClick={open}>
      {signedIn ? `Finish your account to ${to}` : `Log in to ${to}`}
    </button>
  );
}
