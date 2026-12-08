import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Arch } from '../components/Arch';
import { ArticleCard, ProjectCard } from '../components/Cards';
import { ContactButtons } from '../components/ContactButtons';
import { Journey } from '../components/Journey';
import { useTitle } from '../components/Seo';
import { ButtonLink } from '../components/States';
import { useApi } from '../lib/useApi';
import { useSite } from '../lib/SiteContext';
import type { Article, ImpactStat, Paged, Plan, Project, Testimonial } from '../lib/types';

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

  const heroImage = projects.data?.data.find((p) => p.cover?.urls)?.cover ?? null;
  const upcoming = [...(plans.data?.data ?? []), ...(planned.data?.data ?? [])].slice(0, 4);
  const stats = impact.data?.data ?? [];

  return (
    <>
      {/* HERO */}
      <section className="on-dark relative overflow-hidden bg-tea text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 md:grid-cols-[1.15fr_0.85fr] md:py-24">
          <div className="hero-rise">
            <h1 className="text-[2.6rem] leading-[1.08] sm:text-6xl">{site?.site.tagline || t('hero.title')}</h1>
            <p className="mt-6 max-w-xl text-lg text-white/85">{t('hero.sub')}</p>
            <div className="mt-9 flex flex-wrap gap-4">
              <ButtonLink to="/donate" tone="turmeric">{t('hero.help')}</ButtonLink>
              <ButtonLink to="/projects" tone="ghost">{t('hero.work')}</ButtonLink>
            </div>
          </div>
          <div className="mx-auto w-full max-w-sm md:max-w-none">
            <Arch media={heroImage} size="large" tone="tea" priority className="shadow-[0_30px_60px_-30px_rgba(0,0,0,0.6)] ring-8 ring-white/10" />
            <span className="sr-only">{t('hero.placeholderAlt')}</span>
          </div>
        </div>
      </section>

      {/* IMPACT: only real numbers the admin has entered */}
      {stats.length > 0 && (
        <section className="bg-glass" aria-labelledby="impact-h">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 id="impact-h" className="mb-10 text-3xl">{t('home.impactTitle')}</h2>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4">
              {stats.map((s) => (
                <div key={s.id}>
                  <dd className="font-display text-5xl text-tea">{s.value.toLocaleString()}{s.suffix ?? ''}</dd>
                  <dt className="mt-1 text-muted">{s.label}</dt>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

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
        <div className="mt-12"><Link to="/projects" className="font-semibold text-lagoon underline underline-offset-4">{t('home.allWork')}</Link></div>
      </section>

      {/* FUTURE PLANS on the journey line */}
      {upcoming.length > 0 && (
        <section className="bg-glass" aria-labelledby="plans-h">
          <div className="mx-auto max-w-5xl px-5 py-20">
            <div className="mb-14 max-w-2xl">
              <h2 id="plans-h" className="text-3xl sm:text-4xl">{t('home.plansTitle')}</h2>
              <p className="mt-3 text-lg text-muted">{t('home.plansSub')}</p>
            </div>
            <Journey plans={upcoming} compact />
            <div className="mt-12"><Link to="/plans" className="font-semibold text-lagoon underline underline-offset-4">{t('home.allPlans')}</Link></div>
          </div>
        </section>
      )}

      {/* TESTIMONIALS: hidden entirely until real, consented stories exist */}
      {stories.data && stories.data.data.length > 0 && (
        <section className="mx-auto max-w-6xl px-5 py-20" aria-labelledby="stories-h">
          <h2 id="stories-h" className="mb-10 text-3xl sm:text-4xl">{t('home.storiesTitle')}</h2>
          <div className="grid gap-6 md:grid-cols-3">
            {stories.data.data.map((s) => (
              <figure key={s.id} className="rounded-[2rem] bg-glass p-8">
                <span className="font-display text-6xl leading-none text-hibiscus" aria-hidden="true">“</span>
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
          <div className="mt-6"><Link to="/news" className="font-semibold text-lagoon underline underline-offset-4">{t('home.allNews')}</Link></div>
        </section>
      )}

      {/* CLOSING CALL */}
      <section className="on-dark mx-5 mt-16 overflow-hidden rounded-[2.5rem] bg-tea text-white md:mx-auto md:max-w-6xl">
        <div className="px-8 py-16 text-center sm:px-16">
          <h2 className="mx-auto max-w-2xl text-3xl sm:text-4xl">{t('home.ctaTitle')}</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/85">{t('home.ctaText')}</p>
          <div className="mt-8 flex flex-col items-center gap-5">
            <ContactButtons variant="dark" />
            <ButtonLink to="/donate" tone="turmeric">{t('nav.help')}</ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
