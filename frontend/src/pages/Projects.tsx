import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProjectCard } from '../components/Cards';
import { useTitle } from '../components/Seo';
import { Empty, ErrorState, Loading, PageHeader } from '../components/States';
import { useApi } from '../lib/useApi';
import type { Paged, Project } from '../lib/types';

const CATS = ['all', 'project', 'baw_baw_yathra', 'shelter', 'other'] as const;

export default function Projects() {
  const { t } = useTranslation();
  useTitle(t('work.title'));
  const [cat, setCat] = useState<(typeof CATS)[number]>('all');
  const { data, loading, error } = useApi<Paged<Project>>(`/projects?limit=24${cat === 'all' ? '' : `&category=${cat}`}`);
  return (
    <>
      <PageHeader title={t('work.title')} sub={t('work.sub')} />
      <div className="mx-auto max-w-6xl px-5 py-12">
        <div role="group" aria-label={t('work.title')} className="mb-10 flex flex-wrap gap-2">
          {CATS.map((c) => (
            <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)} className={`rounded-full px-5 py-2.5 font-semibold transition-colors ${cat === c ? 'bg-tea text-white' : 'bg-glass text-tea hover:bg-glass-deep'}`}>
              {t(`work.filters.${c}`)}
            </button>
          ))}
        </div>
        {loading && <Loading />}
        {error && <ErrorState />}
        {data && (data.data.length === 0 ? <Empty text={t('work.empty')} /> : (
          <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-3">{data.data.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        ))}
      </div>
    </>
  );
}
