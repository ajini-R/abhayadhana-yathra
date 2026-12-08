import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Tr } from './types';

export const LANG_TABS = [
  { code: 'en', label: 'English' },
  { code: 'si', label: 'සිංහල' },
  { code: 'ta', label: 'தமிழ்' },
] as const;
export type TabLang = 'en' | 'si' | 'ta';

export const inputCls = 'mt-1.5 w-full rounded-xl border-2 border-glass-deep bg-white px-4 py-3 text-base focus:border-lagoon disabled:bg-glass';
export const btn = {
  primary: 'inline-flex items-center justify-center gap-2 rounded-full bg-turmeric px-6 py-3 font-semibold text-ink transition-colors hover:bg-turmeric-deep disabled:opacity-50',
  dark: 'inline-flex items-center justify-center gap-2 rounded-full bg-tea px-6 py-3 font-semibold text-white transition-colors hover:bg-tea-soft disabled:opacity-50',
  quiet: 'inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 font-semibold text-tea ring-2 ring-glass-deep transition-colors hover:bg-glass-deep disabled:opacity-50',
  danger: 'inline-flex items-center justify-center gap-2 rounded-full bg-hibiscus px-5 py-2.5 font-semibold text-white transition-colors hover:opacity-90 disabled:opacity-50',
};

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl border border-glass-deep bg-white p-6 ${className}`}>{children}</section>;
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-3xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Field({ label, help, error, id, children }: { label: string; help?: string; error?: string; id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold">{label}</label>
      {children}
      {help && <p className="mt-1 text-sm text-muted">{help}</p>}
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-hibiscus">{error}</p>}
    </div>
  );
}

const BADGES: Record<string, string> = {
  draft: 'bg-glass-deep text-tea', published: 'bg-tea text-white', archived: 'bg-white text-muted ring-1 ring-glass-deep',
  pending: 'bg-turmeric text-ink', approved: 'bg-lagoon text-white', rejected: 'bg-hibiscus text-white', resolved: 'bg-tea text-white',
};
const BADGE_TEXT: Record<string, string> = { draft: 'Draft', published: 'Published', archived: 'Archived', pending: 'New', approved: 'Approved', rejected: 'Rejected', resolved: 'Resolved' };
export function Badge({ status }: { status: string }) {
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${BADGES[status] ?? BADGES.draft}`}>{BADGE_TEXT[status] ?? status}</span>;
}

/** A translated field's three language tabs. A dot means that language already has text. */
export function LangTabs({ lang, onChange, filled }: { lang: TabLang; onChange: (l: TabLang) => void; filled: Record<TabLang, boolean> }) {
  return (
    <div role="tablist" aria-label="Language to edit" className="flex flex-wrap gap-2">
      {LANG_TABS.map((l) => (
        <button key={l.code} role="tab" type="button" aria-selected={lang === l.code} onClick={() => onChange(l.code)}
          className={`rounded-full px-5 py-2.5 font-semibold transition-colors ${lang === l.code ? 'bg-tea text-white' : 'bg-glass text-tea hover:bg-glass-deep'}`}>
          {l.label}{filled[l.code] && <span className="ml-2 inline-block h-2 w-2 rounded-full bg-turmeric align-middle" aria-label="has text" />}
        </button>
      ))}
    </div>
  );
}

export function filledLangs(values: Tr[]): Record<TabLang, boolean> {
  const f = { en: false, si: false, ta: false };
  for (const v of values) for (const l of ['en', 'si', 'ta'] as const) if (v?.[l]?.trim()) f[l] = true;
  return f;
}

/** One text box for the current language of a translated value. */
export function TrField({ id, label, value, onChange, lang, rows, max, required, help, error }: {
  id: string; label: string; value: Tr; onChange: (v: Tr) => void; lang: TabLang; rows?: number; max: number; required?: boolean; help?: string; error?: string;
}) {
  const text = value?.[lang] ?? '';
  const set = (t: string) => onChange({ ...value, [lang]: t });
  const hint = lang === 'en' ? help : 'If you leave this empty, visitors will see the English text.';
  return (
    <Field id={`${id}-${lang}`} label={label + (required && lang === 'en' ? ' (required)' : '')} help={hint} error={error}>
      {rows ? (
        <textarea id={`${id}-${lang}`} lang={lang} rows={rows} maxLength={max} value={text} onChange={(e) => set(e.target.value)} className={inputCls} />
      ) : (
        <input id={`${id}-${lang}`} lang={lang} maxLength={max} value={text} onChange={(e) => set(e.target.value)} className={inputCls} />
      )}
    </Field>
  );
}

/** Native <dialog>: the browser gives us focus trapping and the Esc key for free. */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={`m-auto w-[calc(100%-2rem)] rounded-3xl p-0 backdrop:bg-ink/60 ${wide ? 'max-w-4xl' : 'max-w-lg'}`} aria-label={title}>
      {open && (
        <div className="max-h-[85vh] overflow-y-auto p-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="text-2xl">{title}</h2>
            <button type="button" onClick={onClose} className={btn.quiet}>Close</button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

// ---- Toasts: a calm confirmation after every action ----
const ToastCtx = createContext<(msg: string, kind?: 'ok' | 'error') => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const timer = useRef<number>(0);
  const show = useCallback((msg: string, kind: 'ok' | 'error' = 'ok') => {
    setT({ msg, kind });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setT(null), kind === 'error' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4">
        {t && <p className={`pointer-events-auto max-w-md rounded-2xl px-5 py-3 font-semibold shadow-lg ${t.kind === 'ok' ? 'bg-tea text-white' : 'bg-hibiscus text-white'}`}>{t.msg}</p>}
      </div>
    </ToastCtx.Provider>
  );
}

// ---- Ask before anything permanent ----
interface ConfirmOpts { title: string; text: string; yes: string; danger?: boolean }
export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOpts | null>(null);
  const resolver = useRef<(v: boolean) => void>(() => {});
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((res) => { resolver.current = res; setOpts(o); }), []);
  const done = (v: boolean) => { setOpts(null); resolver.current(v); };
  const dialog = (
    <Modal open={!!opts} onClose={() => done(false)} title={opts?.title ?? ''}>
      <p className="text-muted">{opts?.text}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className={opts?.danger ? btn.danger : btn.dark} onClick={() => done(true)}>{opts?.yes}</button>
        <button type="button" className={btn.quiet} onClick={() => done(false)}>Cancel</button>
      </div>
    </Modal>
  );
  return { confirm, dialog };
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <p role="status" className="py-10 text-center text-muted">{label}</p>;
}
export function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'error' }) {
  return <p role={kind === 'error' ? 'alert' : undefined} className={`rounded-2xl px-5 py-4 ${kind === 'error' ? 'bg-hibiscus/10 font-semibold text-hibiscus' : 'bg-glass text-tea'}`}>{children}</p>;
}
