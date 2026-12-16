import { authChanged } from '../lib/realtime';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import type { Lang } from '../lib/types';
import { useTitle } from '../components/Seo';
import { PageHeader } from '../components/States';

/** Sign-in page for approved volunteers. Pending and rejected accounts get a clear reason. */
export default function VolunteerLogin() {
  const { t, i18n } = useTranslation();
  useTitle(t('volunteer.login.title'));
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/volunteer/auth/login', i18n.language as Lang, { method: 'POST', body: JSON.stringify({ email, password }) });
      authChanged(); // the bell appears and the live connection joins my private room
      navigate('/volunteer/me');
    } catch (err) {
      // The server sends a code; we show our own translated text for it.
      const code = err instanceof ApiError ? err.code : undefined;
      const status = err instanceof ApiError ? err.status : 0;
      setError(
        code === 'ACCOUNT_PENDING' ? t('volunteer.login.pending')
          : code === 'ACCOUNT_REJECTED' ? t('volunteer.login.rejected')
            : status === 429 ? t('volunteer.login.tooMany')
              : status === 401 || status === 400 ? t('volunteer.login.wrong')
                : t('volunteer.errors.generic'),
      );
    } finally {
      setBusy(false);
    }
  };

  const input = 'mt-1.5 w-full rounded-xl border-2 border-glass-deep bg-white px-4 py-3 focus:border-lagoon';
  return (
    <>
      <PageHeader title={t('volunteer.login.title')} sub={t('volunteer.login.sub')} />
      <form onSubmit={submit} className="mx-auto max-w-md space-y-6 px-5 py-12">
        <div>
          <label htmlFor="vl-email" className="font-semibold">{t('volunteer.email')}</label>
          <input id="vl-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor="vl-password" className="font-semibold">{t('volunteer.login.password')}</label>
          <input id="vl-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        </div>
        {error && <p role="alert" className="font-semibold text-hibiscus">{error}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-full bg-turmeric px-8 py-4 font-semibold text-ink transition-colors hover:bg-turmeric-deep disabled:opacity-60">
          {busy ? t('volunteer.login.submitting') : t('volunteer.login.submit')}
        </button>
        <p className="text-muted">
          {t('volunteer.login.noAccount')}{' '}
          <Link to="/volunteer" className="font-semibold text-lagoon underline underline-offset-4">{t('volunteer.login.apply')}</Link>
        </p>
      </form>
    </>
  );
}
