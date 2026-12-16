import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../lib/api';

/**
 * Talks to /api/finance/* (Step 9). Used by BOTH the admin and the Treasurer:
 * the server decides what each may do, the screens only hide buttons that would be refused.
 */
export async function financeApi<T>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? 'GET', credentials: 'same-origin' };
  if (opts.form) init.body = opts.form;
  else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    init.headers = { 'Content-Type': 'application/json' };
  }
  let res: Response;
  try {
    res = await fetch('/api/finance' + path, init);
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check that the backend is running.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error?.message ?? 'Something went wrong.', json?.error?.fields);
  return json as T;
}

/** Load finance data; call reload() after a change. */
export function useFinanceData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let off = false;
    setLoading(true);
    financeApi<T>(path)
      .then((d) => { if (!off) { setData(d); setError(''); setStatus(200); } })
      .catch((e) => {
        if (off) return;
        setStatus(e instanceof ApiError ? e.status : 0);
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, status, reload };
}
