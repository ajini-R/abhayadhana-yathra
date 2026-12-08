import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from './api';
import type { Lang } from './types';

export interface ApiState<T> { data: T | null; loading: boolean; error: boolean }

/** Load data from the API; reloads when the path or the language changes. */
export function useApi<T>(path: string | null): ApiState<T> {
  const { i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const [state, setState] = useState<ApiState<T>>({ data: null, loading: !!path, error: false });
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: false }));
    api<T>(path, lang)
      .then((data) => !cancelled && setState({ data, loading: false, error: false }))
      .catch(() => !cancelled && setState({ data: null, loading: false, error: true }));
    return () => { cancelled = true; };
  }, [path, lang]);
  return state;
}
