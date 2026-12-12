'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, TOKEN_KEY } from './api';

export type Role = 'OWNER' | 'MANAGER' | 'EMPLOYEE' | 'INVENTORY' | 'TAILOR';
export interface User { id: number; name: string; email: string; role: Role }

interface Ctx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}
const AuthContext = createContext<Ctx>(null as unknown as Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return setLoading(false);
    api<User>('/auth/me').then(setUser).catch(() => setUser(null)).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<{ token: string; user: User }>('/auth/login', { body: { email, password } });
    localStorage.setItem(TOKEN_KEY, res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    window.location.href = '/login';
  }, []);

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** UI-side permission checks. They only hide buttons: the backend enforces the same rules. */
const groups = {
  admin: ['OWNER'],
  mgmt: ['OWNER', 'MANAGER'],
  stock: ['OWNER', 'MANAGER', 'INVENTORY'],
  frontDesk: ['OWNER', 'MANAGER', 'EMPLOYEE'],
  custody: ['OWNER', 'MANAGER', 'INVENTORY', 'EMPLOYEE'],
  jobEdit: ['OWNER', 'MANAGER', 'EMPLOYEE', 'TAILOR'],
  consume: ['OWNER', 'MANAGER', 'INVENTORY', 'TAILOR'],
  planMaterial: ['OWNER', 'MANAGER', 'EMPLOYEE', 'INVENTORY'],
} as const;
export type Permission = keyof typeof groups;
export const can = (user: User | null, p: Permission) => !!user && (groups[p] as readonly string[]).includes(user.role);
