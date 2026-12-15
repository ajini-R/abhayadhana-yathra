import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Animal, Article, Project } from '../lib/types';
import { Arch } from './Arch';

export function ProjectCard({ p }: { p: Project }) {
  const { t } = useTranslation();
  return (
    <Link to={`/projects/${p.slug}`} className="group block">
      <Arch media={p.cover} className="transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transition-none" />
      <p className="mt-5 text-sm font-semibold text-lagoon">{t(`plans.status.${p.progressStatus}`)}</p>
      <h3 className="mt-1 text-2xl group-hover:text-lagoon">{p.title}</h3>
      {p.summary && <p className="mt-2 line-clamp-3 text-muted">{p.summary}</p>}
      <span className="mt-3 inline-block font-semibold text-lagoon underline underline-offset-4">{t('common.readMore')}</span>
    </Link>
  );
}

export function ArticleCard({ a }: { a: Article }) {
  const { t, i18n } = useTranslation();
  const date = a.publishedAt ? new Date(a.publishedAt).toLocaleDateString(i18n.language, { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  return (
    <Link to={`/news/${a.slug}`} className="group flex gap-5 rounded-3xl p-3 transition-colors hover:bg-glass">
      <div className="w-28 shrink-0 sm:w-36">
        <Arch media={a.cover} small size="thumb" />
      </div>
      <div className="min-w-0 self-center">
        {date && <p className="text-sm text-muted">{date}</p>}
        <h3 className="mt-1 text-xl group-hover:text-lagoon">{a.title}</h3>
        {a.excerpt && <p className="mt-1 line-clamp-2 text-muted">{a.excerpt}</p>}
        <span className="sr-only">{t('news.read')}</span>
      </div>
    </Link>
  );
}

export function AnimalCard({ a }: { a: Animal }) {
  const { t } = useTranslation();
  return (
    <article className="text-center">
      <Arch media={a.cover} />
      <h3 className="mt-5 text-2xl">{a.name}</h3>
      <p className="text-muted">{a.species}</p>
      <p className="mx-auto mt-3 inline-block rounded-full bg-glass px-4 py-1.5 text-sm font-semibold text-tea">{t(`shelter.status.${a.careStatus}`)}</p>
      {a.story && <p className="mt-3 line-clamp-4 text-left text-muted">{a.story}</p>}
    </article>
  );
}
