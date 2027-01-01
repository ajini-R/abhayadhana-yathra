import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { BarChart3, FolderOpen, Home, Image, KeyRound, Menu, MessageSquare, PawPrint, Route, Settings, History, Newspaper, X, ExternalLink, Users, HandCoins, Wallet } from 'lucide-react';
import { useAuth } from './AuthContext';
import AdminBell from './AdminBell';
import { useAdminData } from './useAdminData';
import { ToastProvider, Spinner, btn } from './ui';
import type { Meta } from './types';
import { BrandName } from '../components/BrandName';

const NAV = [
  { to: '/admin', label: 'Dashboard', icon: Home, end: true },
  { to: '/admin/feedback', label: 'Feedback', icon: MessageSquare, badge: 'feedback' },
  { to: '/admin/volunteers', label: 'Volunteers', icon: Users, badge: 'volunteers' },
  { to: '/admin/donors', label: 'Donors', icon: HandCoins },
  { to: '/admin/finance', label: 'Finance', icon: Wallet },
  { to: '/admin/projects', label: 'Projects', icon: FolderOpen, badge: 'projects' },
  { to: '/admin/plans', label: 'Future plans', icon: Route },
  { to: '/admin/news', label: 'News', icon: Newspaper },
  { to: '/admin/animals', label: 'Animals', icon: PawPrint },
  { to: '/admin/media', label: 'Photos & videos', icon: Image },
  { to: '/admin/impact', label: 'Impact numbers', icon: BarChart3 },
  { to: '/admin/settings', label: 'Site & contact', icon: Settings },
  { to: '/admin/activity', label: 'Activity', icon: History },
  { to: '/admin/account', label: 'My password', icon: KeyRound },
] as const;

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { admin, logout } = useAuth();
  const pendingFeedback = useAdminData<{ meta: Meta }>('/feedback?status=pending&limit=1');
  const pendingVolunteers = useAdminData<{ meta: Meta }>('/volunteers?status=pending&limit=1');
  const joinRequests = useAdminData<{ meta: Meta }>('/projects/member-requests');
  // Step 10: when a notification arrives, reload the "waiting" badges at once (no page reload needed).
  const refreshBadges = useCallback(() => {
    pendingFeedback.reload();
    pendingVolunteers.reload();
    joinRequests.reload();
  }, [pendingFeedback.reload, pendingVolunteers.reload, joinRequests.reload]);
  // How many items are waiting, per menu entry that shows a badge.
  const counts: Record<string, number> = {
    feedback: pendingFeedback.data?.meta.pending ?? 0,
    volunteers: pendingVolunteers.data?.meta.pending ?? 0,
    projects: joinRequests.data?.meta.pending ?? 0, // volunteers asking to join a project
  };
  return (
    <div className="on-dark flex h-full flex-col bg-navy text-white">
      <div className="px-5 pb-4 pt-6">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <img src="/logo-256.webp" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-full ring-2 ring-white/80" />
            <div>
              <p><BrandName className="text-2xl leading-snug" /></p>
              <p className="mt-1 text-sm text-white/70">Admin area</p>
            </div>
          </div>
          <AdminBell onAny={refreshBadges} />
        </div>
      </div>
      <nav aria-label="Admin" className="flex-1 overflow-y-auto px-3">
        <ul className="space-y-1">
          {NAV.map(({ to, label, icon: Icon, ...rest }) => (
            <li key={to}>
              <NavLink to={to} end={'end' in rest} onClick={onNavigate}
                className={({ isActive }) => `flex items-center gap-3 rounded-2xl px-4 py-3 font-semibold transition-colors ${isActive ? 'bg-white text-navy' : 'text-white/90 hover:bg-white/10'}`}>
                <Icon size={20} aria-hidden="true" />
                <span className="flex-1">{label}</span>
                {'badge' in rest && (counts[rest.badge] ?? 0) > 0 && <span className="rounded-full bg-gold px-2.5 py-0.5 text-sm text-ink" aria-label={`${counts[rest.badge]} waiting`}>{counts[rest.badge]}</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="space-y-3 border-t border-white/15 p-5">
        <Link to="/" target="_blank" className="flex items-center gap-2 text-white/90 underline underline-offset-4 hover:text-gold"><ExternalLink size={16} aria-hidden="true" /> View public site</Link>
        <p className="text-sm text-white/70">Signed in as {admin?.name}</p>
        <button onClick={logout} className={btn.quiet}>Sign out</button>
      </div>
    </div>
  );
}

export default function AdminLayout() {
  const { admin, checking } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);
  // Keep search engines away from the admin area.
  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'robots';
    m.content = 'noindex, nofollow';
    document.head.appendChild(m);
    return () => { m.remove(); };
  }, []);

  if (checking) return <Spinner />;
  if (!admin) return <Navigate to="/admin/login" replace state={{ from: pathname }} />;
  return (
    <ToastProvider>
      <div className="print-block min-h-screen bg-mist lg:grid lg:grid-cols-[17rem_1fr]">
        <aside className="no-print sticky top-0 hidden h-screen lg:block"><Sidebar /></aside>
        <div className="no-print sticky top-0 z-30 flex items-center justify-between bg-navy px-4 py-3 text-white lg:hidden">
          <span className="font-display text-lg">Admin</span>
          <button onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="admin-drawer" aria-label={open ? 'Close menu' : 'Open menu'} className="rounded-full p-2 hover:bg-white/10">{open ? <X /> : <Menu />}</button>
        </div>
        {open && <div id="admin-drawer" className="fixed inset-x-0 bottom-0 top-[3.5rem] z-20 lg:hidden"><Sidebar onNavigate={() => setOpen(false)} /></div>}
        <main id="admin-main" className="min-w-0 px-4 py-8 sm:px-8 lg:px-12"><div className="mx-auto max-w-5xl"><Outlet /></div></main>
      </div>
    </ToastProvider>
  );
}
