import { useCallback, useEffect, useState } from 'react';
import { adminApi, errorText } from './adminApi';

/** Load admin data; call reload() after a change. */
export function useAdminData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let off = false;
    setLoading(true);
    adminApi<T>(path)
      .then((d) => { if (!off) { setData(d); setError(''); } })
      .catch((e) => { if (!off) setError(errorText(e)); })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload };
}
