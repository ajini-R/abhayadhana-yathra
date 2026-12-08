import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimalCard } from '../components/Cards';
import { useTitle } from '../components/Seo';
import { Empty, ErrorState, Loading, PageHeader } from '../components/States';
import { useApi } from '../lib/useApi';
import type { Animal, Paged } from '../lib/types';

const FILTERS = ['all', 'in_care', 'adopted', 'released'] as const;

export default function Shelter() {
  const { t } = useTranslation();
  useTitle(t('shelter.title'));
  const [f, setF] = useState<(typeof FILTERS)[number]>('all');
  const { data, loading, error } = useApi<Paged<Animal>>(`/animals?limit=24${f === 'all' ? '' : `&careStatus=${f}`}`);
  return (
    <>
      <PageHeader title={t('shelter.title')} sub={t('shelter.sub')} />
      <div className="mx-auto max-w-6xl px-5 py-12">
        <div role="group" aria-label={t('shelter.title')} className="mb-10 flex flex-wrap gap-2">
          {FILTERS.map((c) => (
            <button key={c} aria-pressed={f === c} onClick={() => setF(c)} className={`rounded-full px-5 py-2.5 font-semibold transition-colors ${f === c ? 'bg-tea text-white' : 'bg-glass text-tea hover:bg-glass-deep'}`}>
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
