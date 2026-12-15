import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { Testimonial } from '../lib/types';

/** One published story: who it is from, the words, the (chosen) name, and the project it is about. */
export function StoryCard({ s, showProject = true }: { s: Testimonial; showProject?: boolean }) {
  const { t } = useTranslation();
  return (
    <figure className="rounded-[2rem] bg-glass p-8">
      <p className="text-sm font-semibold text-lagoon">{t(`stories.from.${s.authorType}`)}</p>
      <span className="mt-2 block font-display text-6xl leading-none text-hibiscus" aria-hidden="true">“</span>
      <blockquote lang={s.language} className="-mt-2 whitespace-pre-line text-lg">{s.message}</blockquote>
      <figcaption className="mt-5 font-semibold">
        {s.displayName}
        {s.displayRelationship && <span className="block font-normal text-muted">{s.displayRelationship}</span>}
        {showProject && s.projectSlug && s.projectTitle && (
          <Link to={`/projects/${s.projectSlug}`} className="mt-2 block font-normal text-lagoon underline underline-offset-4">
            {t('stories.about', { project: s.projectTitle })}
          </Link>
        )}
      </figcaption>
    </figure>
  );
}
