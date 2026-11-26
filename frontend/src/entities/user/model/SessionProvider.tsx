import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '@/shared/api';
import { getSessionUser, login, logout, updateProfile } from '../api/userApi';
import { SessionContext } from './SessionContext';
import type { SessionContextValue } from './SessionContext';
import type { User } from './types';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    const expired = () => setUser(null);
    window.addEventListener("laundry-session-expired", expired);
    getSessionUser().then(u => { if (alive) setUser(u); }).catch(() => {}).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; window.removeEventListener("laundry-session-expired", expired); };
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      loading,
      isAdmin: user?.role === 'admin',
      login: async (name, email, password, register) => {
        const loggedIn = await login(name, email, password, register);
        setUser(loggedIn);
        return loggedIn;
      },
      logout: async () => {
        await logout();
        setUser(null);
      },
      updateProfile: async (patch) => {
        if (!user) throw new ApiError('Сначала войдите в аккаунт', 401);
        const updated = await updateProfile(user.id, patch);
        setUser(updated);
        return updated;
      },
    }),
    [user, loading],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}
