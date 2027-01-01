import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Project } from '../lib/types';

/**
 * Projects in ONE row of cards, with left and right arrows to slide to the others (UI/UX plan, feature 8).
 * Laptop: 3 cards visible · tablet: 2 · phone: 1 (and you can swipe).
 */
export function ProjectCarousel({ projects }: { projects: Project[] }) {
  const { t } = useTranslation();
  const rowRef = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  // Hide the left arrow at the start and the right arrow at the end.
  const update = () => {
    const el = rowRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  };
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [projects.length]);

  // Move by exactly one card (card width + the gap between cards).
  const slide = (dir: 1 | -1) => {
    const el = rowRef.current;
    const card = el?.querySelector('li');
    if (!el || !card) return;
    const step = card.getBoundingClientRect().width + 24;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * step, behavior: reduce ? 'auto' : 'smooth' });
  };

  const arrow = 'absolute top-[28%] z-10 grid h-12 w-12 place-items-center rounded-full bg-white text-2xl text-navy shadow-lg ring-1 ring-navy/10 transition hover:bg-gold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-gold';

  return (
    <div className="relative">
      {!atStart && (
        <button type="button" onClick={() => slide(-1)} aria-label={t('home.prevProjects')} className={`${arrow} -left-3 sm:-left-6`}>
          <span aria-hidden="true">‹</span>
        </button>
      )}
      {!atEnd && (
        <button type="button" onClick={() => slide(1)} aria-label={t('home.nextProjects')} className={`${arrow} -right-3 sm:-right-6`}>
          <span aria-hidden="true">›</span>
        </button>
      )}

      <ul
        ref={rowRef}
        onScroll={update}
        className="flex snap-x snap-mandatory gap-6 overflow-x-auto scroll-smooth pb-6 pt-1 [scrollbar-width:none] motion-reduce:scroll-auto [&::-webkit-scrollbar]:hidden"
      >
        {projects.map((p) => (
          <li key={p.id} className="w-[85%] shrink-0 snap-start sm:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)]">
            <ProjectSlide p={p} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProjectSlide({ p }: { p: Project }) {
  const { t } = useTranslation();
  const src = p.cover?.kind === 'image' ? p.cover.urls?.medium : undefined;
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_8px_28px_-12px_rgba(27,20,100,0.35)] ring-1 ring-navy/5">
      <div className="relative aspect-[4/3] overflow-hidden bg-navy">
        {src ? (
          <img
            src={src}
            alt={p.cover?.alt ?? ''}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transition-none"
          />
        ) : (
          // No photo yet (for example programmes that only have YouTube videos): calm logo panel.
          <div className="grid h-full w-full place-items-center" aria-hidden="true">
            <img src="/logo-256.webp" alt="" className="h-24 w-24 rounded-full bg-white p-1 opacity-90" />
          </div>
        )}
        <span className="absolute right-4 top-4 rounded-full bg-gold px-4 py-1.5 text-sm font-bold uppercase tracking-wide text-navy">
          {t(`plans.status.${p.progressStatus}`)}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-2xl leading-snug">
          {/* The whole card is clickable, but there is only one link for screen readers. */}
          <Link to={`/projects/${p.slug}`} className="after:absolute after:inset-0 group-hover:text-sky focus-visible:outline-none">
            {p.title}
          </Link>
        </h3>
        {p.summary && <p className="mt-3 line-clamp-3 text-muted">{p.summary}</p>}
        <span aria-hidden="true" className="mt-auto pt-5 text-sm font-bold uppercase tracking-wide text-sky">
          {t('common.readMore')} »
        </span>
      </div>
    </article>
  );
}
