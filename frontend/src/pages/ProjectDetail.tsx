import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Photo } from '../components/Arch';
import { Markdown } from '../components/Markdown';
import { useTitle } from '../components/Seo';
import { ErrorState, Loading } from '../components/States';
import { MediaGrid } from '../components/MediaGrid';
import { useApi } from '../lib/useApi';
import type { Project } from '../lib/types';

export default function ProjectDetail() {
  const { slug } = useParams();
  const { t } = useTranslation();
  const { data, loading, error } = useApi<{ data: Project }>(`/projects/${slug}`);
  const p = data?.data;
  useTitle(p?.title);
  if (loading) return <Loading />;
  if (error || !p) return <ErrorState />;
  return (
    <article className="mx-auto max-w-3xl px-5 py-12">
      <Link to="/projects" className="font-semibold text-lagoon underline underline-offset-4">{t('common.back')}</Link>
      <h1 className="mt-6 text-4xl sm:text-5xl">{p.title}</h1>
      {p.summary && <p className="mt-4 text-xl text-muted">{p.summary}</p>}
      <Photo media={p.cover} size="large" className="mt-8 w-full" />
      <div className="mt-8"><Markdown>{p.body}</Markdown></div>
      {p.gallery && p.gallery.length > 0 && (
        <section className="mt-12" aria-label={t('work.gallery')}>
          <h2 className="mb-5 text-2xl">{t('work.gallery')}</h2>
          <MediaGrid items={p.gallery} />
        </section>
      )}
    </article>
  );
}
