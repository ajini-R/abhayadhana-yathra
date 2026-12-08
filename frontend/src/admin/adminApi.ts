import { ApiError } from '../lib/api';

/** Talks to /api/admin/*. The login cookie is sent automatically by the browser. */
export async function adminApi<T>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? 'GET', credentials: 'same-origin' };
  if (opts.form) init.body = opts.form;
  else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    init.headers = { 'Content-Type': 'application/json' };
  }
  let res: Response;
  try {
    res = await fetch('/api/admin' + path, init);
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check that the backend is running.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('admin-unauthorized'));
    throw new ApiError(res.status, json?.error?.message ?? 'Something went wrong.', json?.error?.fields);
  }
  return json as T;
}

/** Turn any error into a sentence a non-technical person can act on. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const first = e.fields ? Object.values(e.fields)[0] : '';
    return first && e.message === 'Some fields are invalid.' ? first : e.message;
  }
  return 'Something went wrong. Please try again.';
}
