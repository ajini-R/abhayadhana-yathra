import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimalCard } from '../components/Cards';
import { useTitle } from '../components/Seo';
import { Empty, ErrorState, Loading, PageHeader } from '../components/States';
import { useApi } from '../lib/useApi';
import type { Animal, Paged, Project } from '../lib/types';

// The sanctuary land has its own programme page. If it is not published yet, this box simply does not show.
const SANCTUARY_SLUG = 'abhaya-bhoomiya';

const FILTERS = ['all', 'in_care', 'adopted', 'released'] as const;

export default function Shelter() {
  const { t } = useTranslation();
  useTitle(t('shelter.title'));
  const [f, setF] = useState<(typeof FILTERS)[number]>('all');
  const sanctuary = useApi<{ data: Project }>(`/projects/${SANCTUARY_SLUG}`).data?.data;
  const { data, loading, error } = useApi<Paged<Animal>>(`/animals?limit=24${f === 'all' ? '' : `&careStatus=${f}`}`);
  return (
    <>
      <PageHeader title={t('shelter.title')} sub={t('shelter.sub')} />
      <div className="mx-auto max-w-6xl px-5 py-12">
        {sanctuary && (
          <section aria-labelledby="sanctuary-title" className="mb-12 rounded-3xl border-l-4 border-gold bg-mist p-6 sm:p-8">
            <p className="text-sm font-semibold text-sky">{t('shelter.sanctuaryKicker')}</p>
            <h2 id="sanctuary-title" className="mt-1 text-3xl">{sanctuary.title}</h2>
            {sanctuary.summary && <p className="mt-3 max-w-3xl text-lg text-ink">{sanctuary.summary}</p>}
            <Link to={`/projects/${SANCTUARY_SLUG}`} className="mt-4 inline-block font-semibold text-sky underline underline-offset-4 hover:text-navy">
              {t('shelter.sanctuaryLink')}
            </Link>
          </section>
        )}
        <div role="group" aria-label={t('shelter.title')} className="mb-10 flex flex-wrap gap-2">
          {FILTERS.map((c) => (
            <button key={c} aria-pressed={f === c} onClick={() => setF(c)} className={`rounded-full px-5 py-2.5 font-semibold transition-colors ${f === c ? 'bg-navy text-white' : 'bg-mist text-navy hover:bg-mist-deep'}`}>
              {t(`shelter.filters.${c}`)}
            </button>
          ))}
        </div>
        {loading && <Loading />}
        {error && <ErrorState />}
        {data && (data.data.length === 0 ? <Empty text={t('shelter.empty')} /> : (
          <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-3">{data.data.map((a) => <AnimalCard key={a.id} a={a} />)}</div>
        ))}
      </div>
    </>
  );
}
