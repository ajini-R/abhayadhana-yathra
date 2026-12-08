import { useTranslation } from 'react-i18next';
import { useTitle } from '../components/Seo';
import { Empty, ButtonLink, ErrorState, Loading, PageHeader } from '../components/States';
import { useApi } from '../lib/useApi';
import type { Paged, Testimonial } from '../lib/types';

export default function Stories() {
  const { t } = useTranslation();
  useTitle(t('stories.title'));
  const { data, loading, error } = useApi<Paged<Testimonial>>('/testimonials?limit=30');
  return (
    <>
      <PageHeader title={t('stories.title')} sub={t('stories.sub')} />
      <div className="mx-auto max-w-5xl px-5 py-12">
        {loading && <Loading />}
        {error && <ErrorState />}
        {data && (data.data.length === 0 ? (
          <Empty title={t('stories.emptyTitle')} text={t('stories.emptyText')} action={<ButtonLink to="/feedback">{t('stories.share')}</ButtonLink>} />
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {data.data.map((s) => (
              <figure key={s.id} className="rounded-[2rem] bg-glass p-8">
                <span className="font-display text-6xl leading-none text-hibiscus" aria-hidden="true">“</span>
                <blockquote className="-mt-2 whitespace-pre-line text-lg">{s.message}</blockquote>
                <figcaption className="mt-5 font-semibold">{s.displayName}{s.displayRelationship && <span className="block font-normal text-muted">{s.displayRelationship}</span>}</figcaption>
              </figure>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
