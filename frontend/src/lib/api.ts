import type { Lang } from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) {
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
  if (!res.ok) throw new ApiError(res.status, json?.error?.message ?? 'error', json?.error?.fields);
  return json as T;
}
