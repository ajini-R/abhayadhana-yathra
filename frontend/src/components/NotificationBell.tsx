import { useEffect, useId, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AppNotification } from '../lib/realtime';

/**
 * A bell with an unread count and a list (Step 10). Used by the admin area and the volunteer's header.
 * It only SHOWS things: the text of each message comes from `describe`, so the admin version can be
 * English while the volunteer version follows the chosen language.
 */
export interface BellLabels {
  title: string;
  empty: string;
  markAll: string;
  unread: (n: number) => string;
  open: (n: number) => string;
}

export default function NotificationBell({
  items, unread, describe, labels, onRead, onReadAll, tone = 'light', align = 'right', lang,
}: {
  items: AppNotification[];
  unread: number;
  describe: (n: AppNotification) => string;
  labels: BellLabels;
  onRead: (id: number) => void;
  onReadAll: () => void;
  tone?: 'light' | 'dark';
  align?: 'left' | 'right';
  lang?: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const box = useRef<HTMLDivElement>(null);
  // Close when clicking outside or pressing Escape (keyboard users need a way out too).
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const btn = tone === 'dark' ? 'text-white hover:bg-white/10' : 'text-tea hover:bg-glass';
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={panelId} aria-label={labels.open(unread)}
        className={`relative rounded-full p-2.5 ${btn}`}>
        <Bell size={22} aria-hidden="true" />
        {unread > 0 && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 min-w-[1.35rem] rounded-full bg-turmeric px-1.5 text-center text-xs font-bold leading-[1.35rem] text-ink">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div id={panelId} role="region" aria-label={labels.title}
          className={`absolute z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-white text-ink shadow-xl ring-1 ring-glass-deep ${align === 'right' ? 'right-0' : 'left-0'}`}>
          <div className="flex items-center justify-between gap-3 border-b border-glass-deep px-4 py-3">
            <p className="font-semibold">{labels.title}{unread > 0 && <span className="ml-2 text-sm font-normal text-muted">{labels.unread(unread)}</span>}</p>
            {unread > 0 && <button type="button" onClick={onReadAll} className="text-sm font-semibold text-lagoon underline">{labels.markAll}</button>}
          </div>
          {items.length === 0 ? <p className="px-4 py-6 text-muted">{labels.empty}</p> : (
            <ul className="max-h-[26rem] divide-y divide-glass overflow-y-auto">
              {items.map((n) => {
                const text = describe(n);
                const when = new Date(n.createdAt).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });
                const inner = (
                  <>
                    <span className="flex items-start gap-2">
                      {!n.readAt && <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-lagoon" />}
                      <span className={n.readAt ? 'text-muted' : 'font-semibold'}>{text}</span>
                    </span>
                    <span className="mt-0.5 block pl-4 text-xs text-muted">{when}</span>
                  </>
                );
                return (
                  <li key={n.id}>
                    {n.link
                      ? <Link to={n.link} onClick={() => { onRead(n.id); setOpen(false); }} className="block px-4 py-3 hover:bg-glass">{inner}</Link>
                      : <button type="button" onClick={() => onRead(n.id)} className="block w-full px-4 py-3 text-left hover:bg-glass">{inner}</button>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
