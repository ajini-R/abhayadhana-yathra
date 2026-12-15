import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StoryCard } from '../components/StoryCard';
import { useTitle } from '../components/Seo';
import { Empty, ButtonLink, ErrorState, Loading, PageHeader } from '../components/States';
import { useApi } from '../lib/useApi';
import type { FeedbackAuthor, Paged, Testimonial } from '../lib/types';

// People the charity helped come first: their words matter most.
const FILTERS = ['all', 'beneficiary', 'volunteer', 'donor', 'visitor'] as const;

export default function Stories() {
  const { t } = useTranslation();
  useTitle(t('stories.title'));
  const [from, setFrom] = useState<'all' | FeedbackAuthor>('all');
  const { data, loading, error } = useApi<Paged<Testimonial>>(`/testimonials?limit=30${from === 'all' ? '' : `&author=${from}`}`);
  return (
    <>
      <PageHeader title={t('stories.title')} sub={t('stories.sub')} />
      <div className="mx-auto max-w-5xl px-5 py-12">
        <div role="group" aria-label={t('stories.title')} className="mb-10 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button key={f} aria-pressed={from === f} onClick={() => setFrom(f)}
              className={`rounded-full px-5 py-2.5 font-semibold transition-colors ${from === f ? 'bg-tea text-white' : 'bg-glass text-tea hover:bg-glass-deep'}`}>
              {t(`stories.from.${f}`)}
            </button>
          ))}
        </div>
        {loading && <Loading />}
        {error && <ErrorState />}
        {data && (data.data.length === 0 ? (
          <Empty title={t('stories.emptyTitle')} text={t('stories.emptyText')} action={<ButtonLink to="/feedback">{t('stories.share')}</ButtonLink>} />
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {data.data.map((s) => <StoryCard key={s.id} s={s} />)}
          </div>
        ))}
      </div>
    </>
  );
}
