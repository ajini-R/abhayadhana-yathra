import { useTranslation } from 'react-i18next';
import { ArticleCard } from '../components/Cards';
import { useTitle } from '../components/Seo';
import { Empty, ErrorState, Loading, PageHeader } from '../components/States';
import { useApi } from '../lib/useApi';
import type { Article, Paged } from '../lib/types';

export default function News() {
  const { t } = useTranslation();
  useTitle(t('news.title'));
  const { data, loading, error } = useApi<Paged<Article>>('/articles?limit=30');
  return (
    <>
      <PageHeader title={t('news.title')} sub={t('news.sub')} />
      <div className="mx-auto max-w-4xl px-5 py-12">
        {loading && <Loading />}
        {error && <ErrorState />}
        {data && (data.data.length === 0 ? <Empty text={t('news.empty')} /> : <div className="space-y-3">{data.data.map((a) => <ArticleCard key={a.id} a={a} />)}</div>)}
      </div>
    </>
  );
}
