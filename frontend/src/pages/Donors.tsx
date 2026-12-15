import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useTitle } from '../components/Seo';
import { ButtonLink, Empty, ErrorState, Loading, PageHeader } from '../components/States';
import { formatRupees } from '../lib/money';
import { useApi } from '../lib/useApi';
import type { Paged, PublicDonor } from '../lib/types';

/**
 * Public "Our supporters" page.
 * The API only sends donors who agreed to be shown; the photo and the amount each need their own "yes".
 * This page simply leaves out anything that comes back empty.
 */
export default function Donors() {
  const { t, i18n } = useTranslation();
  useTitle(t('donors.title'));
  const { data, loading, error } = useApi<Paged<PublicDonor>>('/donors?limit=50');
  return (
    <>
      <PageHeader title={t('donors.title')} sub={t('donors.sub')} />
      <div className="mx-auto max-w-5xl px-5 py-12">
        {loading && <Loading />}
        {error && <ErrorState />}
        {data && (data.data.length === 0 ? (
          <Empty title={t('donors.emptyTitle')} text={t('donors.emptyText')} action={<ButtonLink to="/donate">{t('nav.help')}</ButtonLink>} />
        ) : (
          <>
            <ul className="grid gap-6 md:grid-cols-2">
              {data.data.map((d) => (
                <li key={d.id} className="flex gap-5 rounded-[2rem] bg-glass p-7">
                  {d.photoUrl
                    ? <img src={d.photoUrl} alt={t('donors.photoAlt', { name: d.name })} loading="lazy" className="h-20 w-20 shrink-0 rounded-full object-cover" />
                    : <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white font-display text-3xl text-tea">{d.name.trim().charAt(0)}</span>}
                  <div className="min-w-0">
                    <h2 className="text-2xl">{d.name}</h2>
                    {d.totalGiven && <p className="mt-1 font-semibold text-lagoon">{t('donors.gave', { amount: formatRupees(d.totalGiven, i18n.language) })}</p>}
                    {d.message && <blockquote className="mt-3 whitespace-pre-line text-lg">“{d.message}”</blockquote>}
                    {d.projects.length > 0 && (
                      <p className="mt-3 text-muted">
                        {t('donors.supported')}{' '}
                        {d.projects.map((p, i) => (
                          <span key={p.slug}>
                            {i > 0 && ', '}
                            <Link to={`/projects/${p.slug}`} className="text-lagoon underline underline-offset-4">{p.title}</Link>
                          </span>
                        ))}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-10 max-w-2xl text-muted">{t('donors.quiet')}</p>
          </>
        ))}
        <section className="mt-14 rounded-[2.5rem] bg-tea p-8 text-white on-dark sm:p-12" aria-labelledby="help-too">
          <h2 id="help-too" className="text-3xl">{t('donors.helpToo')}</h2>
          <p className="mt-3 max-w-xl text-white/85">{t('donate.lead')}</p>
          <div className="mt-6"><ButtonLink to="/donate" tone="turmeric">{t('nav.help')}</ButtonLink></div>
        </section>
      </div>
    </>
  );
}
