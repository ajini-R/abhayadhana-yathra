import { useTranslation } from 'react-i18next';
import { MediaGrid } from '../components/MediaGrid';
import { useTitle } from '../components/Seo';
import { Empty, ErrorState, Loading, PageHeader } from '../components/States';
import { useApi } from '../lib/useApi';
import type { Media, Paged } from '../lib/types';

export default function Gallery() {
  const { t } = useTranslation();
  useTitle(t('gallery.title'));
  const { data, loading, error } = useApi<Paged<Media>>('/gallery?limit=60');
  return (
    <>
      <PageHeader title={t('gallery.title')} sub={t('gallery.sub')} />
      <div className="mx-auto max-w-6xl px-5 py-12">
        {loading && <Loading />}
        {error && <ErrorState />}
        {data && (data.data.length === 0 ? <Empty text={t('gallery.empty')} /> : <MediaGrid items={data.data} />)}
      </div>
    </>
  );
}
