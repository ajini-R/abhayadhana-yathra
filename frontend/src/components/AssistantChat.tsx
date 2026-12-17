import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { socialUrls } from '../lib/social';
import { useSite } from '../lib/SiteContext';

/**
 * Step 11: the "Ask us" AI assistant on public pages.
 *
 * The browser NEVER talks to Gemini. It talks to OUR server (/api/assistant/chat),
 * which keeps the secret key and adds only public website facts.
 * The answer arrives in small pieces ("streaming"), so the words appear while they are written.
 * The conversation lives only in this tab's memory: nothing is saved anywhere.
 */

interface Msg { role: 'user' | 'model'; text: string; error?: boolean }

/** Links in answers: our own pages, WhatsApp, Telegram and email only. Anything else becomes plain text. */
function SafeLink({ href, children, allowed }: { href?: string; children?: ReactNode; allowed: Set<string> }) {
  if (href?.startsWith('/') && !href.startsWith('//')) return <Link to={href} className="font-semibold text-sky underline underline-offset-2">{children}</Link>;
  // Contact links, plus ONLY the exact social links the admin set (never any other web address).
  if (href && (/^(https:\/\/(wa\.me|t\.me)\/|mailto:)/.test(href) || allowed.has(href))) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-sky underline underline-offset-2">{children}</a>;
  }
  return <span>{children}</span>;
}

function Answer({ text }: { text: string }) {
  const site = useSite();
  const allowed = socialUrls(site);
  return (
    <div className="space-y-2 [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc">
      {/* react-markdown never renders raw HTML, so an answer cannot inject scripts. Images are dropped. */}
      <ReactMarkdown components={{ a: (p) => <SafeLink href={p.href} allowed={allowed}>{p.children}</SafeLink>, img: () => null }}>{text}</ReactMarkdown>
    </div>
  );
}

export default function AssistantChat() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { pathname } = useLocation();
  const [status, setStatus] = useState<{ enabled: boolean; welcome: string | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Is the assistant switched on (and does the server have a Gemini key)?
  useEffect(() => {
    let off = false;
    fetch(`/api/assistant/status?lang=${lang}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!off) setStatus(j?.data ?? { enabled: false, welcome: null }); })
      .catch(() => { if (!off) setStatus({ enabled: false, welcome: null }); });
    return () => { off = true; };
  }, [lang]);

  // Keyboard: focus the text box when the chat opens; Escape closes it.
  // After closing, focus goes back to the "Ask us" button. It must happen AFTER React has drawn
  // the button again (it is hidden while the chat is open), so it is done here, in an effect.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open) {
      if (wasOpen.current) openerRef.current?.focus();
      return;
    }
    wasOpen.current = true;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Keep the newest message in view while the answer streams in.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  // Stop a running answer if the visitor leaves the page.
  useEffect(() => () => { abort.current?.abort(); }, []);

  const ask = useCallback(async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    // Memory: the last 3 questions and 3 answers (never error messages).
    const history = messages.filter((m) => !m.error && m.text).slice(-6).map(({ role, text }) => ({ role, text }));
    setMessages((m) => [...m, { role: 'user', text: q }, { role: 'model', text: '' }]);
    setInput('');
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    const fail = (text: string) => setMessages((m) => [...m.slice(0, -1), { role: 'model', text, error: true }]);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, history, lang }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const code = (await res.json().catch(() => null))?.error?.code;
        fail(code === 'RATE_LIMITED' || code === 'ASSISTANT_BUSY' ? t('assistant.limit') : code === 'ASSISTANT_OFF' ? t('assistant.off') : t('assistant.error'));
        return;
      }
      // READ THE STREAM: pieces of bytes arrive; we cut them into lines, each line is one JSON message.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let gotText = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const msg = JSON.parse(line) as { t: 'delta' | 'done' | 'error'; text?: string; code?: string };
          if (msg.t === 'delta' && msg.text) {
            gotText = true;
            const piece = msg.text;
            // Add the new piece to the last (assistant) message.
            setMessages((m) => [...m.slice(0, -1), { role: 'model', text: m[m.length - 1]!.text + piece }]);
          } else if (msg.t === 'error') {
            if (!gotText) fail(msg.code === 'BUSY' ? t('assistant.busy') : t('assistant.error'));
          }
        }
      }
    } catch {
      if (!controller.signal.aborted) fail(t('assistant.error'));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }, [busy, messages, lang, t]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(input);
  };

  // Hidden when switched off, and on the Treasurer's private finance pages.
  if (!status?.enabled || pathname.startsWith('/finance')) return null;
  const suggestions = [t('assistant.s1'), t('assistant.s2'), t('assistant.s3')];

  return (
    <>
      {!open && (
        <button ref={openerRef} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-navy px-5 py-3.5 font-semibold text-white shadow-xl hover:bg-ink focus-visible:outline focus-visible:outline-4 focus-visible:outline-gold">
          <MessageCircle size={22} aria-hidden="true" /> {t('assistant.open')}
        </button>
      )}
      {open && (
        <section role="dialog" aria-modal="false" aria-labelledby="assistant-title"
          className="fixed bottom-3 right-3 z-50 flex h-[min(36rem,calc(100dvh-1.5rem))] w-[min(25rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[1.75rem] bg-white shadow-2xl ring-1 ring-mist-deep">
          <header className="flex items-center justify-between gap-3 bg-navy px-5 py-4 text-white">
            <div>
              <h2 id="assistant-title" className="font-display text-xl">{t('assistant.title')}</h2>
              <p className="text-sm text-white/80">{t('assistant.sub')}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t('assistant.close')} className="rounded-full p-2 hover:bg-white/10">
              <X aria-hidden="true" />
            </button>
          </header>

          {/* role="log": screen readers announce new messages as they arrive */}
          <div role="log" aria-live="polite" aria-busy={busy} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            <div className="max-w-[90%] rounded-2xl rounded-tl-sm bg-mist px-4 py-3">{status.welcome || t('assistant.welcome')}</div>
            {messages.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-navy px-4 py-3 text-white' : `max-w-[90%] rounded-2xl rounded-tl-sm px-4 py-3 ${m.error ? 'bg-heart/10 text-ink' : 'bg-mist'}`}>
                <span className="sr-only">{m.role === 'user' ? t('assistant.you') : t('assistant.bot')}: </span>
                {m.role === 'user' ? m.text : m.text ? <Answer text={m.text} /> : <span className="text-muted">{t('assistant.thinking')}</span>}
              </div>
            ))}
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => void ask(s)} className="rounded-full bg-white px-3.5 py-2 text-left text-sm font-semibold text-navy ring-2 ring-mist-deep hover:bg-mist-deep">{s}</button>
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={submit} className="border-t border-mist-deep p-3">
            <div className="flex items-end gap-2">
              <label htmlFor="assistant-input" className="sr-only">{t('assistant.placeholder')}</label>
              <textarea id="assistant-input" ref={inputRef} rows={1} value={input} maxLength={500} disabled={busy}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(input); } }}
                placeholder={t('assistant.placeholder')}
                className="max-h-32 min-h-[2.75rem] flex-1 resize-none rounded-2xl border-2 border-mist-deep px-3.5 py-2.5 focus:border-sky focus:outline-none" />
              <button type="submit" disabled={busy || !input.trim()} aria-label={t('assistant.send')}
                className="rounded-full bg-gold p-3 text-ink disabled:opacity-50"><Send size={20} aria-hidden="true" /></button>
            </div>
            <p className="mt-2 text-xs text-muted">{t('assistant.privacy')}</p>
          </form>
        </section>
      )}
    </>
  );
}
