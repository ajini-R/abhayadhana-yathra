import { createContext, useContext, type ReactNode } from 'react';
import { useApi } from './useApi';
import type { SiteSettings } from './types';

const Ctx = createContext<SiteSettings | null>(null);

/** Loads site name, tagline, about text and contact channels once for the whole app. */
export function SiteProvider({ children }: { children: ReactNode }) {
  const { data } = useApi<{ data: SiteSettings }>('/settings/public');
  return <Ctx.Provider value={data?.data ?? null}>{children}</Ctx.Provider>;
}
export const useSite = () => useContext(Ctx);
