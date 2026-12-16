import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from './api';
import type { Lang } from './types';

export interface ApiState<T> { data: T | null; loading: boolean; error: boolean }

/** Load data from the API. `reload()` asks again (Step 10: used when a live update arrives). */
export function useApi<T>(path: string | null): ApiState<T> & { reload: () => void } {
  const { i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const [state, setState] = useState<ApiState<T>>({ data: null, loading: !!path, error: false });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((x) => x + 1), []);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    // On a reload we keep showing the old data while loading, so the page does not flash.
    setState((s) => ({ ...s, loading: true, error: false }));
    api<T>(path, lang)
      .then((data) => !cancelled && setState({ data, loading: false, error: false }))
      .catch(() => !cancelled && setState({ data: null, loading: false, error: true }));
    return () => { cancelled = true; };
  }, [path, lang, tick]);
  return { ...state, reload };
}
