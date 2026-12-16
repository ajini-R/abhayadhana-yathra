import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Photo } from '../components/Arch';
import { Markdown } from '../components/Markdown';
import { useTitle } from '../components/Seo';
import { ErrorState, Loading } from '../components/States';
import { MediaGrid } from '../components/MediaGrid';
import { formatDay } from '../lib/date';
import { useProjectLive } from '../lib/realtime';
import { useApi } from '../lib/useApi';
import type { Paged, Project, ProjectTeam, ProjectUpdate, Testimonial } from '../lib/types';
import { StoryCard } from '../components/StoryCard';

export default function ProjectDetail() {
  const { slug } = useParams();
  const { t, i18n } = useTranslation();
  const project = useApi<{ data: Project }>(`/projects/${slug}`);
  const { data, loading, error } = project;
  // Loaded separately, so the main story shows even if these are slow.
  const team = useApi<{ data: ProjectTeam }>(`/projects/${slug}/team`);
  const updates = useApi<{ data: ProjectUpdate[] }>(`/projects/${slug}/updates`);
  // Step 10: when the admin changes this project (progress, team, a new update), reload it live.
  // The message only says "this project changed"; the data comes from the normal public API.
  const { reload: reloadProject } = project;
  const { reload: reloadTeam } = team;
  const { reload: reloadUpdates } = updates;
  const onLive = useCallback(() => {
    reloadProject();
    reloadTeam();
    reloadUpdates();
  }, [reloadProject, reloadTeam, reloadUpdates]);
  useProjectLive(slug, onLive);
  const stories = useApi<Paged<Testimonial>>(`/testimonials?project=${slug}&limit=6`);
  const p = data?.data;
  useTitle(p?.title);
  if (loading && !data) return <Loading />; // on a live reload, keep showing the page
  if (error || !p) return <ErrorState />;

  const lang = i18n.language;
  const start = formatDay(p.startDate, lang);
  const end = formatDay(p.endDate, lang);
  const when = start && end ? t('project.dates', { start, end }) : start ? t('project.from', { date: start }) : end ? t('project.until', { date: end }) : '';
  const tm = team.data?.data;
  const ups = updates.data?.data ?? [];

  return (
    <article className="mx-auto max-w-3xl px-5 py-12">
      <Link to="/projects" className="font-semibold text-lagoon underline underline-offset-4">{t('common.back')}</Link>
      <p className="mt-6 font-semibold text-lagoon">{t(`plans.status.${p.progressStatus}`)}{when && ` · ${when}`}</p>
      <h1 className="mt-2 text-4xl sm:text-5xl">{p.title}</h1>
      {p.summary && <p className="mt-4 text-xl text-muted">{p.summary}</p>}

      {p.progressPercent !== null && (
        <div className="mt-6">
          <div className="flex justify-between text-sm font-semibold"><span>{t('project.progressLabel')}</span><span>{t('project.progress', { percent: p.progressPercent })}</span></div>
          <div role="progressbar" aria-label={t('project.progressLabel')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.progressPercent}
            className="mt-2 h-3 overflow-hidden rounded-full bg-glass-deep">
            <div className="h-full rounded-full bg-lagoon" style={{ width: `${p.progressPercent}%` }} />
          </div>
        </div>
      )}

      <Photo media={p.cover} size="large" className="mt-8 w-full" />
      <div className="mt-8"><Markdown>{p.body}</Markdown></div>

      {tm && (
        <section className="mt-14" aria-labelledby="team-h">
          <h2 id="team-h" className="text-3xl">{t('project.teamTitle')}</h2>
          <p className="mt-2 text-muted">
            {tm.volunteersNeeded ? t('project.volunteers', { joined: tm.joinedCount, needed: tm.volunteersNeeded })
              : tm.joinedCount > 0 ? t('project.volunteersJoined', { count: tm.joinedCount }) : ''}
          </p>
          {tm.joinedCount === 0 ? <p className="mt-4 rounded-[2rem] bg-glass p-6">{t('project.teamEmpty')}</p> : (
            <>
              {tm.members.length > 0 && (
                <ul className="mt-6 grid grid-cols-2 gap-6 sm:grid-cols-3">
                  {tm.members.map((m) => (
                    <li key={m.id} className="text-center">
                      <img src={m.photoUrl} alt={m.name} loading="lazy" className="mx-auto h-28 w-28 rounded-full object-cover ring-4 ring-glass-deep" />
                      <p className="mt-3 font-semibold">{m.name}</p>
                      <p className="text-sm text-muted">{t(`project.roles.${m.role}`)}</p>
                    </li>
                  ))}
                </ul>
              )}
              {tm.othersCount > 0 && <p className="mt-5 text-muted">{t('project.others', { count: tm.othersCount })}</p>}
            </>
          )}
        </section>
      )}

      <section className="mt-14" aria-labelledby="stories-h">
        <h2 id="stories-h" className="text-3xl">{t('project.storiesTitle')}</h2>
        {stories.data && stories.data.data.length > 0 && (
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            {stories.data.data.map((s) => <StoryCard key={s.id} s={s} showProject={false} />)}
          </div>
        )}
        <Link to={`/feedback?project=${p.slug}`} className="mt-5 inline-block font-semibold text-lagoon underline underline-offset-4">{t('project.shareStory')}</Link>
      </section>

      {p.progressStatus !== 'completed' && (
        <section className="mt-10 rounded-[2rem] bg-glass p-6 sm:p-8" aria-labelledby="join-h">
          <h2 id="join-h" className="text-2xl">{t('project.joinTitle')}</h2>
          <p className="mt-2 text-muted">{t('project.joinText')}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/volunteer" className="rounded-full bg-turmeric px-6 py-3 font-semibold text-ink hover:bg-turmeric-deep">{t('project.joinApply')}</Link>
            <Link to="/volunteer/me" className="rounded-full bg-white px-6 py-3 font-semibold text-tea ring-2 ring-glass-deep hover:bg-glass-deep">{t('project.joinSignIn')}</Link>
          </div>
        </section>
      )}

      {ups.length > 0 && (
        <section className="mt-14" aria-labelledby="updates-h">
          <h2 id="updates-h" className="text-3xl">{t('project.updatesTitle')}</h2>
          <ul className="mt-5 divide-y divide-glass-deep">
            {ups.map((u) => (
              <li key={u.id} className="py-5">
                <p className="text-sm text-muted">{new Date(u.publishedAt).toLocaleDateString(lang, { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                <Link to={`/news/${u.slug}`} className="mt-1 block text-xl font-semibold text-tea underline-offset-4 hover:text-lagoon hover:underline">{u.title}</Link>
                {u.excerpt && <p className="mt-1 text-muted">{u.excerpt}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.gallery && p.gallery.length > 0 && (
        <section className="mt-12" aria-label={t('work.gallery')}>
          <h2 className="mb-5 text-2xl">{t('work.gallery')}</h2>
          <MediaGrid items={p.gallery} />
        </section>
      )}
    </article>
  );
}
