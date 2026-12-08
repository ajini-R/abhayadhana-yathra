import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

export function Loading() {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-20 text-muted">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-lagoon border-t-transparent motion-reduce:animate-none" aria-hidden="true" />
      {t('common.loading')}
    </div>
  );
}

export function ErrorState() {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mx-auto max-w-md py-20 text-center">
      <p className="mb-5 text-muted">{t('common.error')}</p>
      <button onClick={() => window.location.reload()} className="rounded-full bg-tea px-6 py-3 font-semibold text-white hover:bg-tea-soft">
        {t('common.retry')}
      </button>
    </div>
  );
}

/** An empty page is an invitation, not a dead end. */
export function Empty({ title, text, action }: { title?: string; text: string; action?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md rounded-[2rem] bg-glass px-8 py-14 text-center">
      {title && <h2 className="mb-3 text-2xl">{title}</h2>}
      <p className="text-muted">{text}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ButtonLink({ to, children, tone = 'primary' }: { to: string; children: ReactNode; tone?: 'primary' | 'ghost' | 'turmeric' }) {
  const tones = {
    primary: 'bg-tea text-white hover:bg-tea-soft',
    turmeric: 'bg-turmeric text-ink hover:bg-turmeric-deep',
    ghost: 'border-2 border-current hover:bg-white/10',
  };
  return (
    <Link to={to} className={`inline-flex items-center justify-center rounded-full px-7 py-3.5 font-semibold transition-colors ${tones[tone]}`}>
      {children}
    </Link>
  );
}

export function PageHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <header className="bg-glass">
      <div className="mx-auto max-w-6xl px-5 py-14 sm:py-20">
        <h1 className="max-w-3xl text-4xl sm:text-5xl">{title}</h1>
        {sub && <p className="mt-4 max-w-2xl text-lg text-muted">{sub}</p>}
      </div>
    </header>
  );
}
