import { authChanged } from '../lib/realtime';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { api, apiForm, ApiError } from '../lib/api';
import type { Lang } from '../lib/types';
import { useTitle } from '../components/Seo';
import { Loading, PageHeader } from '../components/States';
import { MyProjects } from '../components/MyProjects';

type Position = 'member' | 'committee_member' | 'secretary' | 'treasurer' | 'chairman';
interface Me { id: number; name: string; email: string; phone: string; city: string; skills: string; availability: string; motivation: string; position: Position; hasPhoto: boolean; photoConsent: boolean }
type Editable = Pick<Me, 'name' | 'phone' | 'city' | 'skills' | 'availability' | 'motivation'>;

/** An approved volunteer's own page: see their position and edit their details. */
export default function VolunteerProfile() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  useTitle(t('volunteer.me.title'));
  const [me, setMe] = useState<Me | null>(null);
  const [form, setForm] = useState<Editable | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [photoVersion, setPhotoVersion] = useState(0); // changes after an upload, so the browser shows the new photo
  const [photoStatus, setPhotoStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    api<{ data: Me }>('/volunteer/me', lang)
      .then((r) => { setMe(r.data); setForm(pick(r.data)); })
      .catch(() => { setSignedOut(true); }); // 401 or 403: not signed in as an approved volunteer
  }, [lang]);

  const goToLogin = useCallback(() => { setSignedOut(true); }, []);

  if (signedOut) return <Navigate to="/volunteer/login" replace />;
  if (!me || !form) return <Loading />;

  const set = (k: keyof Editable) => (e: { target: { value: string } }) => { setForm({ ...form, [k]: e.target.value }); };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const r = await api<{ data: Me }>('/volunteer/me', lang, { method: 'PATCH', body: JSON.stringify(form) });
      setMe(r.data);
      setForm(pick(r.data));
      setStatus({ kind: 'ok', text: t('volunteer.me.saved') });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return void setSignedOut(true);
      const first = err instanceof ApiError && err.fields ? Object.values(err.fields)[0] : undefined;
      setStatus({ kind: 'error', text: first ?? t('volunteer.errors.generic') });
    } finally {
      setBusy(false);
    }
  };

  const changePhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoStatus(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return void setPhotoStatus({ kind: 'error', text: t('volunteer.errors.photoType') });
    if (file.size > 5 * 1024 * 1024) return void setPhotoStatus({ kind: 'error', text: t('volunteer.errors.photoSize') });
    const form = new FormData();
    form.append('photo', file);
    setBusy(true);
    try {
      const r = await apiForm<{ data: Me }>('/volunteer/me/photo', lang, form);
      setMe(r.data);
      setPhotoVersion((v) => v + 1);
      setPhotoStatus({ kind: 'ok', text: t('volunteer.me.photoSaved') });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return void setSignedOut(true);
      setPhotoStatus({ kind: 'error', text: err instanceof ApiError && err.status === 413 ? t('volunteer.errors.photoSize') : t('volunteer.errors.photoType') });
    } finally {
      setBusy(false);
    }
  };

  // Permission is saved the moment the box is ticked or unticked.
  const changeConsent = async (photoConsent: boolean) => {
    setPhotoStatus(null);
    try {
      const r = await api<{ data: Me }>('/volunteer/me', lang, { method: 'PATCH', body: JSON.stringify({ photoConsent }) });
      setMe(r.data);
      setPhotoStatus({ kind: 'ok', text: t('volunteer.me.consentSaved') });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return void setSignedOut(true);
      setPhotoStatus({ kind: 'error', text: t('volunteer.errors.generic') });
    }
  };

  const signOut = async () => {
    await api('/volunteer/auth/logout', lang, { method: 'POST' }).catch(() => {});
    authChanged();
    setSignedOut(true);
  };

  const input = 'mt-1.5 w-full rounded-xl border-2 border-glass-deep bg-white px-4 py-3 focus:border-lagoon';
  const field = (k: keyof Editable, label: string, opts: { type?: string; rows?: number; max: number }) => (
    <div>
      <label htmlFor={`me-${k}`} className="font-semibold">{label}</label>
      {opts.rows
        ? <textarea id={`me-${k}`} rows={opts.rows} maxLength={opts.max} value={form[k]} onChange={set(k)} className={input} />
        : <input id={`me-${k}`} type={opts.type ?? 'text'} maxLength={opts.max} value={form[k]} onChange={set(k)} className={input} />}
    </div>
  );

  return (
    <>
      <PageHeader title={t('volunteer.me.hello', { name: me.name.split(' ')[0] })} />
      <div className="mx-auto max-w-2xl px-5 py-12">
        <p className="rounded-[2rem] bg-glass p-6 text-lg">
          {t('volunteer.me.position')}: <strong>{t(`volunteer.me.positions.${me.position}`)}</strong>
        </p>
        {/* Step 9: the Treasurer keeps the organisation's money records. The server checks the position again. */}
        {me.position === 'treasurer' && (
          <p className="mt-4 rounded-[2rem] bg-tea p-6 text-white on-dark">
            {t('volunteer.me.financeText')}{' '}
            <Link to="/finance" className="font-semibold text-turmeric underline underline-offset-4">{t('volunteer.me.financeLink')}</Link>
          </p>
        )}

        <MyProjects onSignedOut={goToLogin} />

        <section aria-labelledby="photo-h" className="mt-10 space-y-4">
          <h2 id="photo-h" className="text-2xl">{t('volunteer.me.photo')}</h2>
          <div className="flex flex-wrap items-center gap-5">
            {me.hasPhoto && <img src={`/api/volunteer/me/photo?v=${photoVersion}`} alt={me.name} className="h-28 w-28 rounded-full object-cover ring-4 ring-glass-deep" />}
            <label className="cursor-pointer rounded-full bg-tea px-6 py-3 font-semibold text-white hover:bg-tea-soft has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-lagoon">
              {busy ? t('volunteer.me.uploading') : t('volunteer.me.changePhoto')}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void changePhoto(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1.5 h-5 w-5 shrink-0 accent-tea" checked={me.photoConsent} disabled={!me.hasPhoto}
              onChange={(e) => { void changeConsent(e.target.checked); }} />
            <span>{t('volunteer.photoConsent')}<span className="block text-sm text-muted">{t('volunteer.photoConsentHelp')}</span></span>
          </label>
          {photoStatus && <p role={photoStatus.kind === 'error' ? 'alert' : 'status'} className={`font-semibold ${photoStatus.kind === 'error' ? 'text-hibiscus' : 'text-tea'}`}>{photoStatus.text}</p>}
        </section>

        <form onSubmit={save} className="mt-10 space-y-6">
          <h2 className="text-2xl">{t('volunteer.me.edit')}</h2>
          {field('name', t('volunteer.name'), { max: 100 })}
          <p className="text-muted">{t('volunteer.email')}: {me.email}</p>
          <div className="grid gap-6 sm:grid-cols-2">
            {field('phone', t('volunteer.phone'), { type: 'tel', max: 30 })}
            {field('city', t('volunteer.city'), { max: 80 })}
          </div>
          {field('skills', t('volunteer.skills'), { max: 500 })}
          {field('availability', t('volunteer.availability'), { max: 300 })}
          {field('motivation', t('volunteer.motivation'), { rows: 4, max: 1000 })}
          {status && <p role={status.kind === 'error' ? 'alert' : 'status'} className={`font-semibold ${status.kind === 'error' ? 'text-hibiscus' : 'text-tea'}`}>{status.text}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy} className="rounded-full bg-turmeric px-8 py-4 font-semibold text-ink transition-colors hover:bg-turmeric-deep disabled:opacity-60">
              {busy ? t('volunteer.me.saving') : t('volunteer.me.save')}
            </button>
            <button type="button" onClick={signOut} className="rounded-full bg-white px-6 py-4 font-semibold text-tea ring-2 ring-glass-deep hover:bg-glass-deep">
              {t('volunteer.me.signOut')}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

function pick(m: Me): Editable {
  return { name: m.name, phone: m.phone, city: m.city, skills: m.skills, availability: m.availability, motivation: m.motivation };
}
