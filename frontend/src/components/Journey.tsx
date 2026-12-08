import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Plan } from '../lib/types';
import { Markdown } from './Markdown';

const DOT: Record<Plan['planStatus'], string> = {
  planned: 'bg-white border-4 border-lagoon',
  ongoing: 'bg-turmeric border-4 border-turmeric-deep',
  completed: 'bg-tea border-4 border-tea',
};

/** Future plans as stops on a road. A dashed line draws itself down the page as it comes into view. */
export function Journey({ plans, compact }: { plans: Plan[]; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLOListElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (setSeen(true), io.disconnect()), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, [plans.length]);

  return (
    <ol ref={ref} className={`relative ml-4 sm:ml-0 ${seen ? 'journey-visible' : ''}`}>
      <span aria-hidden="true" className={`pointer-events-none absolute bottom-2 left-0 top-3 -ml-px w-0 border-l-[3px] border-dashed border-lagoon/60 transition-opacity duration-[1400ms] sm:left-1/2 sm:-ml-[1.5px] ${seen ? 'opacity-100' : 'opacity-0'}`} />
      {plans.map((p, i) => {
        const left = i % 2 === 0;
        const date = p.targetDate ? new Date(p.targetDate).toLocaleDateString(i18n.language, { year: 'numeric', month: 'long' }) : '';
        return (
          <li key={p.id} className={`relative pb-12 pl-10 last:pb-0 sm:w-1/2 sm:pl-0 ${left ? 'sm:pr-12 sm:text-right' : 'sm:ml-auto sm:pl-12'}`}>
            <span className={`absolute top-1.5 -ml-[0.55rem] h-5 w-5 rounded-full left-0 ${left ? 'sm:left-auto sm:-right-2.5 sm:ml-0' : 'sm:-left-2.5 sm:ml-0'} ${DOT[p.planStatus]}`} aria-hidden="true" />
            <p className="text-sm font-semibold text-lagoon">{t(`plans.status.${p.planStatus}`)}{date && ` · ${t('plans.target')} ${date}`}</p>
            <h3 className="mt-1 text-2xl">{p.title}</h3>
            {!compact && p.description && <div className={`mt-2 text-muted ${left ? 'sm:ml-auto' : ''}`}><Markdown>{p.description}</Markdown></div>}
          </li>
        );
      })}
    </ol>
  );
}
