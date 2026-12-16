import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

/**
 * Step 10: the browser side of real-time.
 *
 * ONE connection per browser tab, shared by every component (a "singleton").
 * The login cookie is sent automatically when the connection opens; the server uses it to
 * put this tab in the signed-in person's private room. After signing in or out we reconnect,
 * so the server reads the new cookie.
 */
let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    // No address: connect to the same site the page came from (Vite forwards /socket.io in development).
    socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
  }
  return socket;
}

/** Call after signing in or out: tells every bell to reload, and reconnects with the new cookie. */
export function authChanged() {
  if (socket) {
    socket.disconnect();
    socket.connect();
  }
  window.dispatchEvent(new Event('auth-changed'));
}

/**
 * Public project page: run `onChange` when the server says this project changed.
 * After a reconnect, the server has forgotten which rooms we were in, so we ask again on every "connect".
 */
export function useProjectLive(slug: string | undefined, onChange: () => void) {
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  }, [onChange]);
  useEffect(() => {
    if (!slug) return;
    const s = getSocket();
    const watch = () => { s.emit('project:watch', slug); };
    const handler = (msg: { slug: string }) => {
      if (msg.slug === slug) cb.current();
    };
    if (s.connected) watch();
    s.on('connect', watch);
    s.on('project:changed', handler);
    return () => {
      s.off('connect', watch);
      s.off('project:changed', handler);
      s.emit('project:unwatch', slug);
    };
  }, [slug]);
}

export interface AppNotification {
  id: number;
  type: string;
  data: Record<string, unknown>;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/**
 * My notifications: the saved list (from the API) + new ones arriving live (from the socket).
 * `signedIn` is false for visitors (the API answered 401), so the bell hides itself.
 */
export function useNotifications(onNew?: (n: AppNotification) => void) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [role, setRole] = useState<'admin' | 'volunteer' | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const newRef = useRef(onNew);
  useEffect(() => {
    newRef.current = onNew;
  }, [onNew]);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications?limit=15', { credentials: 'same-origin' });
      if (!res.ok) { setSignedIn(false); setItems([]); setUnread(0); return; }
      const json = await res.json();
      setItems(json.data);
      setUnread(json.meta.unread);
      setRole(json.meta.role);
      setSignedIn(true);
    } catch {
      setSignedIn(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const s = getSocket();
    const onNotification = (n: AppNotification) => {
      // Put the new one on top (without asking the server again) and count it as unread.
      setItems((xs) => [n, ...xs.filter((x) => x.id !== n.id)].slice(0, 15));
      setUnread((u) => u + 1);
      newRef.current?.(n);
    };
    const onAuth = () => { void load(); };
    s.on('notification', onNotification);
    window.addEventListener('auth-changed', onAuth);
    return () => {
      s.off('notification', onNotification);
      window.removeEventListener('auth-changed', onAuth);
    };
  }, [load]);

  const markRead = useCallback(async (id: number) => {
    setItems((xs) => xs.map((x) => (x.id === id && !x.readAt ? { ...x, readAt: new Date().toISOString() } : x)));
    setUnread((u) => Math.max(0, u - 1));
    await fetch(`/api/notifications/${id}/read`, { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  }, []);

  const markAll = useCallback(async () => {
    setItems((xs) => xs.map((x) => (x.readAt ? x : { ...x, readAt: new Date().toISOString() })));
    setUnread(0);
    await fetch('/api/notifications/read-all', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  }, []);

  return { items, unread, role, signedIn, reload: load, markRead, markAll };
}
