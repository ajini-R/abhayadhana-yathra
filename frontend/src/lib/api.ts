import type { Lang } from './types';

export class ApiError extends Error {
  // `code` is the server's machine-readable reason (for example ACCOUNT_PENDING),
  // so the page can show the right message in the visitor's language.
  constructor(public status: number, message: string, public fields?: Record<string, string>, public code?: string) {
    super(message);
  }
}

/** Fetch JSON from our backend. The language is added automatically so text comes back translated. */
export async function api<T>(path: string, lang: Lang, init?: RequestInit): Promise<T> {
  const url = path + (path.includes('?') ? '&' : '?') + `lang=${lang}`;
  let res: Response;
  try {
    res = await fetch('/api' + url, { headers: { 'Content-Type': 'application/json' }, ...init });
  } catch {
    throw new ApiError(0, 'network');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error?.message ?? 'error', json?.error?.fields, json?.error?.code);
  return json as T;
}

/**
 * Send a form that contains a FILE (for example a photo).
 * The browser builds the "multipart" body itself, so we must NOT set Content-Type here.
 */
export async function apiForm<T>(path: string, lang: Lang, form: FormData, method = 'POST'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}${path.includes('?') ? '&' : '?'}lang=${lang}`, { method, body: form });
  } catch {
    throw new ApiError(0, 'network');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error?.message ?? 'error', json?.error?.fields, json?.error?.code);
  return json as T;
}
