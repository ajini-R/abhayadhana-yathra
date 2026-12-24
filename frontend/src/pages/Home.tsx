import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArticleCard, ProjectCard } from '../components/Cards';
import { ContactButtons } from '../components/ContactButtons';
import { CountUp } from '../components/CountUp';
import { Journey } from '../components/Journey';
import { useTitle } from '../components/Seo';
import { ButtonLink } from '../components/States';
import { useApi } from '../lib/useApi';
import { useSite } from '../lib/SiteContext';
import type { Article, ImpactStat, Paged, Plan, Project, Testimonial } from '../lib/types';

/** The 5 small home photos (public/home/strip-N.jpg), in Ajini's order. pos = which part of the photo stays in the tall card. */
const STRIP = [
  { n: 1, pos: '45% 50%' },
  { n: 2, pos: '50% 50%' },
  { n: 3, pos: '42% 50%' },
  { n: 4, pos: '48% 50%' },
  { n: 5, pos: '55% 50%' },
];

export default function Home() {
  const { t } = useTranslation();
  const site = useSite();
  useTitle();
  const projects = useApi<Paged<Project>>('/projects?limit=3');
  const impact = useApi<{ data: ImpactStat[] }>('/impact');
  const plans = useApi<Paged<Plan>>('/plans?limit=4&planStatus=ongoing');
  const planned = useApi<Paged<Plan>>('/plans?limit=4&planStatus=planned');
  const stories = useApi<Paged<Testimonial>>('/testimonials?limit=3');
  const news = useApi<Paged<Article>>('/articles?limit=3');

  const upcoming = [...(plans.data?.data ?? []), ...(planned.data?.data ?? [])].slice(0, 4);
  const stats = impact.data?.data ?? [];
  const [mainStat, ...otherStats] = stats;

  return (
    <>
      {/* HERO: one fixed photo that fills the screen (UI/UX plan, feature 1) */}
      {/* "sticky" keeps the photo still (behind the see-through header) while the rest of the page slides over it (feature 2) */}
      <section className="sticky top-0 z-0 isolate flex min-h-svh overflow-hidden bg-[#e9e9e9]">
        <picture>
          <source srcSet="/home/hero-hands.webp" type="image/webp" />
          <img
            src="/home/hero-hands.jpg"
            alt={t('hero.photoAlt')}
            className="absolute inset-0 -z-20 h-full w-full object-cover object-[47%_35%] md:object-[40%_center]"
            fetchPriority="high"
          />
        </picture>
        {/* Soft white fade so the words stay easy to read on top of the photo */}
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-white from-30% via-white/70 via-50% to-white/0 to-70% md:bg-gradient-to-l md:from-white/90 md:via-white/45 md:to-white/0" />
        <div className="mx-auto flex w-full max-w-6xl items-end px-5 pb-14 pt-40 md:items-center md:justify-end md:pb-20 md:pt-40">
          <div className="hero-rise min-w-0 max-w-xl text-navy [overflow-wrap:anywhere]">
            <h1 className="text-[2.2rem] leading-[1.1] sm:text-6xl">{site?.site.tagline || t('hero.title')}</h1>
            <div className="mt-9 flex flex-wrap gap-4">
              <ButtonLink to="/donate" tone="gold">{t('hero.help')}</ButtonLink>
              <ButtonLink to="/projects" tone="ghost">{t('hero.work')}</ButtonLink>
            </div>
          </div>
        </div>
      </section>

      {/* CURTAIN: everything after the photo sits on a solid sheet that scrolls up over the still photo (feature 2) */}
      <div className="relative z-10 bg-paper pb-1 shadow-[0_-24px_48px_-16px_rgba(27,20,100,0.35)]">
        {/* THE BIG COUNTING NUMBER + A ROW OF 5 SMALL PHOTOS (UI/UX plan, feature 5).
          The number is the first impact number from admin; with none saved it shows 650+. */}
      <section className="bg-paper" aria-labelledby="impact-h">
        <h2 id="impact-h" className="sr-only">{t('home.impactTitle')}</h2>
        <div className="mx-auto max-w-3xl px-5 pb-14 pt-20 text-center">
          <CountUp
            value={mainStat?.value ?? 650}
            suffix={mainStat ? mainStat.suffix ?? '' : '+'}
            className="block font-display text-7xl leading-none text-navy sm:text-8xl"
          />
          <p className="mt-3 text-lg text-muted">{mainStat?.label ?? t('home.programmesLabel')}</p>
        </div>
        {otherStats.length > 0 && (
          <dl className="mx-auto grid max-w-5xl grid-cols-2 gap-x-6 gap-y-10 px-5 pb-14 text-center md:grid-cols-4">
            {otherStats.map((s) => (
              <div key={s.id}>
                <dd><CountUp value={s.value} suffix={s.suffix ?? ''} className="font-display text-4xl text-navy" /></dd>
                <dt className="mt-1 text-muted">{s.label}</dt>
              </div>
            ))}
          </dl>
        )}
        {/* Black and white; turns to colour when the mouse is on it (or it gets keyboard focus).
            On phones the row scrolls sideways. */}
        <ul
          aria-label={t('home.photosLabel')}
          className="mx-auto flex max-w-6xl snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-20 md:grid md:grid-cols-5 md:overflow-visible"
        >
          {STRIP.map((p) => (
            <li key={p.n} className="w-[60%] shrink-0 snap-center sm:w-[38%] md:w-auto">
              <picture>
                <source srcSet={`/home/strip-${p.n}.webp`} type="image/webp" />
                <img
                  src={`/home/strip-${p.n}.jpg`}
                  alt={t(`home.strip${p.n}`)}
                  loading="lazy"
                  tabIndex={0}
                  style={{ objectPosition: p.pos }}
                  className="aspect-[3/4] w-full rounded-3xl object-cover grayscale transition duration-500 hover:grayscale-0 focus:grayscale-0 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-gold"
                />
              </picture>
            </li>
          ))}
        </ul>
      </section>

      {/* WORK */}
        <section className="mx-auto max-w-6xl px-5 py-20" aria-labelledby="work-h">
          <div className="mb-12 max-w-2xl">
            <h2 id="work-h" className="text-3xl sm:text-4xl">{t('home.workTitle')}</h2>
            <p className="mt-3 text-lg text-muted">{t('home.workSub')}</p>
          </div>
          {projects.data && projects.data.data.length > 0 ? (
            <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-3">
              {projects.data.data.map((p) => <ProjectCard key={p.id} p={p} />)}
            </div>
          ) : (
            <p className="text-muted">{projects.loading ? t('common.loading') : t('work.empty')}</p>
          )}
          <div className="mt-12"><Link to="/projects" className="font-semibold text-sky underline underline-offset-4">{t('home.allWork')}</Link></div>
        </section>

        {/* FUTURE PLANS on the journey line */}
        {upcoming.length > 0 && (
          <section className="bg-mist" aria-labelledby="plans-h">
            <div className="mx-auto max-w-5xl px-5 py-20">
              <div className="mb-14 max-w-2xl">
                <h2 id="plans-h" className="text-3xl sm:text-4xl">{t('home.plansTitle')}</h2>
                <p className="mt-3 text-lg text-muted">{t('home.plansSub')}</p>
              </div>
              <Journey plans={upcoming} compact />
              <div className="mt-12"><Link to="/plans" className="font-semibold text-sky underline underline-offset-4">{t('home.allPlans')}</Link></div>
            </div>
          </section>
        )}

        {/* TESTIMONIALS: hidden entirely until real, consented stories exist */}
        {stories.data && stories.data.data.length > 0 && (
          <section className="mx-auto max-w-6xl px-5 py-20" aria-labelledby="stories-h">
            <h2 id="stories-h" className="mb-10 text-3xl sm:text-4xl">{t('home.storiesTitle')}</h2>
            <div className="grid gap-6 md:grid-cols-3">
              {stories.data.data.map((s) => (
                <figure key={s.id} className="rounded-[2rem] bg-mist p-8">
                  <span className="font-display text-6xl leading-none text-heart" aria-hidden="true">“</span>
                  <blockquote className="-mt-2 text-lg">{s.message}</blockquote>
                  <figcaption className="mt-5 font-semibold">{s.displayName}{s.displayRelationship && <span className="block font-normal text-muted">{s.displayRelationship}</span>}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        {/* NEWS */}
        {news.data && news.data.data.length > 0 && (
          <section className="mx-auto max-w-4xl px-5 py-10" aria-labelledby="news-h">
            <h2 id="news-h" className="mb-6 text-3xl">{t('home.newsTitle')}</h2>
            <div className="space-y-2">{news.data.data.map((a) => <ArticleCard key={a.id} a={a} />)}</div>
            <div className="mt-6"><Link to="/news" className="font-semibold text-sky underline underline-offset-4">{t('home.allNews')}</Link></div>
          </section>
        )}

        {/* CLOSING CALL */}
        <section className="on-dark mx-5 mt-16 overflow-hidden rounded-[2.5rem] bg-navy text-white md:mx-auto md:max-w-6xl">
          <div className="px-8 py-16 text-center sm:px-16">
            <h2 className="mx-auto max-w-2xl text-3xl sm:text-4xl">{t('home.ctaTitle')}</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-white/85">{t('home.ctaText')}</p>
            <div className="mt-8 flex flex-col items-center gap-5">
              <ContactButtons variant="dark" />
              <ButtonLink to="/donate" tone="gold">{t('nav.help')}</ButtonLink>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
