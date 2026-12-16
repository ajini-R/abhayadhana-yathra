import { useCallback, useEffect, useState } from 'react';
import { getSocket } from '../lib/realtime';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { formatDay } from '../lib/date';
import type { Lang, ProjectRole } from '../lib/types';

interface OpenProject {
  id: number; slug: string; title: string; progressStatus: 'planned' | 'ongoing' | 'completed';
  startDate: string | null; endDate: string | null; volunteersNeeded: number | null; joinedCount: number;
  myStatus: 'requested' | 'approved' | 'rejected' | null; myRole: ProjectRole | null;
}

/** On "My profile": open projects, with Ask to join / Cancel / Leave. */
export function MyProjects({ onSignedOut }: { onSignedOut: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const [items, setItems] = useState<OpenProject[] | null>(null);
  const [asking, setAsking] = useState<number | null>(null); // which project's "how can you help" box is open
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ data: OpenProject[] }>('/volunteer/projects', lang);
      setItems(r.data);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSignedOut();
      else setStatus({ kind: 'error', text: t('volunteer.errors.generic') });
    }
  }, [lang, onSignedOut, t]);

  useEffect(() => { void load(); }, [load]);
  // Step 10: when a message arrives (for example "you joined" or "your role changed"), show the new state at once.
  useEffect(() => {
    const s = getSocket();
    const onNotification = () => { void load(); };
    s.on('notification', onNotification);
    return () => { s.off('notification', onNotification); };
  }, [load]);

  const act = async (fn: () => Promise<unknown>, okText: string) => {
    setBusy(true);
    setStatus(null);
    try {
      await fn();
      setStatus({ kind: 'ok', text: okText });
      setAsking(null);
      setMessage('');
      await load();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return void onSignedOut();
      // 409 or 400: the server explains (already asked, project finished, ...).
      setStatus({ kind: 'error', text: err instanceof ApiError && err.message !== 'error' ? err.message : t('volunteer.errors.generic') });
    } finally {
      setBusy(false);
    }
  };
  const join = (id: number) => act(() => api(`/volunteer/projects/${id}/join`, lang, { method: 'POST', body: JSON.stringify({ message }) }), t('volunteer.me.sent'));
  const leave = (id: number) => act(() => api(`/volunteer/projects/${id}/join`, lang, { method: 'DELETE' }), t('volunteer.me.left'));

  const quiet = 'rounded-full bg-white px-5 py-2.5 font-semibold text-tea ring-2 ring-glass-deep hover:bg-glass-deep disabled:opacity-50';
  return (
    <section aria-labelledby="my-projects-h" className="mt-12">
      <h2 id="my-projects-h" className="text-2xl">{t('volunteer.me.projectsTitle')}</h2>
      <p className="mt-1 text-muted">{t('volunteer.me.projectsSub')}</p>
      {status && <p role={status.kind === 'error' ? 'alert' : 'status'} className={`mt-4 font-semibold ${status.kind === 'error' ? 'text-hibiscus' : 'text-tea'}`}>{status.text}</p>}
      {items === null ? <p role="status" className="mt-4 text-muted">{t('common.loading')}</p>
        : items.length === 0 ? <p className="mt-4 rounded-[2rem] bg-glass p-6">{t('volunteer.me.projectsEmpty')}</p> : (
          <ul className="mt-5 space-y-4">
            {items.map((p) => {
              const start = formatDay(p.startDate, lang);
              return (
                <li key={p.id} className="rounded-[2rem] border border-glass-deep bg-white p-5">
                  <p className="text-sm font-semibold text-lagoon">{t(`plans.status.${p.progressStatus}`)}{start && ` · ${t('project.from', { date: start })}`}</p>
                  <Link to={`/projects/${p.slug}`} className="mt-1 block text-xl font-semibold text-tea hover:text-lagoon hover:underline">{p.title}</Link>
                  {p.volunteersNeeded ? <p className="text-sm text-muted">{t('project.volunteers', { joined: p.joinedCount, needed: p.volunteersNeeded })}</p> : null}

                  <div className="mt-4">
                    {p.myStatus === null && (asking === p.id ? (
                      <div className="space-y-3">
                        <label htmlFor={`help-${p.id}`} className="font-semibold">{t('volunteer.me.helpLabel')}</label>
                        <textarea id={`help-${p.id}`} rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)}
                          className="w-full rounded-xl border-2 border-glass-deep bg-white px-4 py-3 focus:border-lagoon" />
                        <div className="flex flex-wrap gap-3">
                          <button type="button" disabled={busy} onClick={() => join(p.id)} className="rounded-full bg-turmeric px-6 py-2.5 font-semibold text-ink hover:bg-turmeric-deep disabled:opacity-50">
                            {busy ? t('volunteer.me.sending') : t('volunteer.me.join')}
                          </button>
                          <button type="button" onClick={() => { setAsking(null); setMessage(''); }} className={quiet}>{t('common.back')}</button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" onClick={() => { setAsking(p.id); setMessage(''); }} className="rounded-full bg-tea px-6 py-2.5 font-semibold text-white hover:bg-tea-soft">{t('volunteer.me.join')}</button>
                    ))}
                    {p.myStatus === 'requested' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="rounded-full bg-turmeric/30 px-4 py-1.5 font-semibold text-ink">{t('volunteer.me.requested')}</span>
                        <button type="button" disabled={busy} onClick={() => leave(p.id)} className={quiet}>{t('volunteer.me.cancel')}</button>
                      </div>
                    )}
                    {p.myStatus === 'approved' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-semibold text-tea">{t('volunteer.me.inTeam', { role: t(`project.roles.${p.myRole ?? 'member'}`) })}</span>
                        <button type="button" disabled={busy} onClick={() => leave(p.id)} className={quiet}>{t('volunteer.me.leave')}</button>
                      </div>
                    )}
                    {p.myStatus === 'rejected' && <p className="text-muted">{t('volunteer.me.rejected')}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
    </section>
  );
}
