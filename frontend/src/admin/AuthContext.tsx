import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { authChanged } from '../lib/realtime';
import { adminApi } from './adminApi';
import type { Admin } from './types';

interface Ctx { admin: Admin | null; checking: boolean; login: (email: string, password: string) => Promise<void>; logout: () => Promise<void> }
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    adminApi<{ data: { admin: Admin } }>('/auth/me')
      .then((r) => setAdmin(r.data.admin))
      .catch(() => setAdmin(null))
      .finally(() => setChecking(false));
    // If any request finds the login has expired, go back to the login screen.
    const onExpired = () => setAdmin(null);
    window.addEventListener('admin-unauthorized', onExpired);
    return () => window.removeEventListener('admin-unauthorized', onExpired);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await adminApi<{ data: { admin: Admin } }>('/auth/login', { method: 'POST', body: { email, password } });
    setAdmin(r.data.admin);
    authChanged(); // reconnect the live connection with the new login cookie
  }, []);
  const logout = useCallback(async () => {
    await adminApi('/auth/logout', { method: 'POST' }).catch(() => {});
    setAdmin(null);
    authChanged();
  }, []);

  return <AuthCtx.Provider value={{ admin, checking, login, logout }}>{children}</AuthCtx.Provider>;
}
export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}
