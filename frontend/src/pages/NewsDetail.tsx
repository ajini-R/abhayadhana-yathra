import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Photo } from '../components/Arch';
import { MediaGrid } from '../components/MediaGrid';
import { Markdown } from '../components/Markdown';
import { useTitle } from '../components/Seo';
import { ErrorState, Loading } from '../components/States';
import { useApi } from '../lib/useApi';
import type { Article } from '../lib/types';

export default function NewsDetail() {
  const { slug } = useParams();
  const { t, i18n } = useTranslation();
  const { data, loading, error } = useApi<{ data: Article }>(`/articles/${slug}`);
  const a = data?.data;
  useTitle(a?.title);
  if (loading) return <Loading />;
  if (error || !a) return <ErrorState />;
  const date = a.publishedAt ? new Date(a.publishedAt).toLocaleDateString(i18n.language, { year: 'numeric', month: 'long', day: 'numeric' }) : '';
  return (
    <article className="mx-auto max-w-3xl px-5 py-12">
      <Link to="/news" className="font-semibold text-lagoon underline underline-offset-4">{t('news.back')}</Link>
      {date && <p className="mt-6 text-muted">{date}</p>}
      <h1 className="mt-2 text-4xl sm:text-5xl">{a.title}</h1>
      <Photo media={a.cover} size="large" className="mt-8 w-full" />
      <div className="mt-8"><Markdown>{a.body}</Markdown></div>
      {a.gallery && a.gallery.length > 0 && <div className="mt-10"><MediaGrid items={a.gallery} /></div>}
    </article>
  );
}
