import { Link } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { useAdminData } from './useAdminData';
import { Notice, PageTitle, Panel, Spinner, btn } from './ui';
import type { ImpactItem, Meta, ProjectMember, SettingsData } from './types';


export default function Dashboard() {
  const { admin } = useAuth();
  const fb = useAdminData<{ meta: Meta }>('/feedback?status=pending&limit=1');
  const vol = useAdminData<{ meta: Meta }>('/volunteers?status=pending&limit=1');
  const waitingVolunteers = vol.data?.meta.pending ?? 0;
  const joins = useAdminData<{ data: ProjectMember[]; meta: Meta }>('/projects/member-requests');
  const joinCount = joins.data?.meta.pending ?? 0;
  const firstJoin = joins.data?.data[0];
  const settings = useAdminData<{ data: SettingsData }>('/settings');
  const impact = useAdminData<{ data: ImpactItem[] }>('/impact');
  const drafts = [
    useAdminData<{ meta: Meta }>('/projects?status=draft&limit=1'),
    useAdminData<{ meta: Meta }>('/plans?status=draft&limit=1'),
    useAdminData<{ meta: Meta }>('/articles?status=draft&limit=1'),
    useAdminData<{ meta: Meta }>('/animals?status=draft&limit=1'),
  ];
  const draftTotal = drafts.reduce((n, d) => n + (d.data?.meta.total ?? 0), 0);
  const pending = fb.data?.meta.pending ?? 0;
  const c = settings.data?.data.contact;
  const noContact = !!c && !c.whatsapp && !c.email && !c.telegram && !c.phone;
  const noTagline = !!settings.data && !settings.data.data.site.tagline.en?.trim();
  const noImpact = !!impact.data && impact.data.data.length === 0;
  const todo = [
    pending > 0 && { to: '/admin/feedback', text: `${pending} new message${pending > 1 ? 's' : ''} waiting`, go: 'Read them' },
    waitingVolunteers > 0 && { to: '/admin/volunteers', text: `${waitingVolunteers} volunteer${waitingVolunteers > 1 ? 's' : ''} waiting for approval`, go: 'Review them' },
    joinCount > 0 && firstJoin && {
      to: `/admin/projects/${firstJoin.projectId}`,
      text: joinCount === 1 ? `${firstJoin.name} asked to join "${firstJoin.projectTitle}"` : `${joinCount} requests to join projects (oldest: ${firstJoin.name}, "${firstJoin.projectTitle}")`,
      go: 'Review',
    },
    draftTotal > 0 && { to: '/admin/projects', text: `${draftTotal} draft${draftTotal > 1 ? 's' : ''} not yet published`, go: 'Review drafts' },
    noContact && { to: '/admin/settings', text: 'No contact details yet, so the WhatsApp, Telegram and email buttons are hidden on the site', go: 'Add contact details' },
    noTagline && { to: '/admin/settings', text: 'The home page headline is still the default', go: 'Write your own' },
    noImpact && { to: '/admin/impact', text: 'No impact numbers yet. They appear on the home page once you add some', go: 'Add numbers' },
  ].filter(Boolean) as { to: string; text: string; go: string }[];

  return (
    <>
      <PageTitle title={`Hello, ${admin?.name.split(' ')[0] ?? ''}`} sub="Here is what needs your attention today." />
      <Panel className="mb-8">
        <h2 className="mb-4 text-2xl">To do</h2>
        {settings.loading || fb.loading ? <Spinner /> : todo.length === 0 ? <Notice>Everything is up to date. Thank you for the care you put into this.</Notice> : (
          <ul className="divide-y divide-glass-deep">
            {todo.map((t) => (
              <li key={t.text} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <span className="max-w-xl">{t.text}</span>
                <Link to={t.to} className={btn.dark}>{t.go}</Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <h2 className="mb-4 text-2xl">Add something new</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {[
          ['/admin/projects/new', 'Add a project', 'Something we did or are doing'],
          ['/admin/plans/new', 'Add a future plan', 'A journey we want to make'],
          ['/admin/news/new', 'Write a news post', 'An update for supporters'],
          ['/admin/animals/new', 'Add an animal', 'A new face at the shelter'],
          ['/admin/media', 'Upload photos', 'Photos and videos for the site'],
          ['/admin/impact', 'Update impact numbers', 'Meals shared, animals treated…'],
        ].map(([to, title, sub]) => (
          <li key={to}><Link to={to!} className="block rounded-3xl border border-glass-deep bg-white p-5 transition-colors hover:border-lagoon"><span className="block text-lg font-semibold text-tea">{title}</span><span className="text-muted">{sub}</span></Link></li>
        ))}
      </ul>
    </>
  );
}
