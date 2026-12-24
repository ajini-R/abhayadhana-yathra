import VolunteerBell from './VolunteerBell';
import AssistantChat from './AssistantChat';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LANGS } from '../i18n';
import { useSite } from '../lib/SiteContext';
import { ContactButtons } from './ContactButtons';
import { FollowUs } from './FollowUs';

const NAV = [
  ['/about', 'nav.about'],
  ['/projects', 'nav.projects'],
  ['/shelter', 'nav.shelter'],
  ['/plans', 'nav.plans'],
  ['/gallery', 'nav.gallery'],
  ['/news', 'nav.news'],
] as const;

function Logo() {
  const { t } = useTranslation();
  const site = useSite();
  return (
    <Link to="/" className="flex items-center gap-3 font-display text-xl text-navy">
      {/* The real logo. alt is empty because the site name right next to it already says what the link is. */}
      <img src="/logo-256.webp" alt="" width={48} height={48} className="h-12 w-12 shrink-0" />
      <span className="whitespace-nowrap">{site?.site.name || t('brand')}</span>
    </Link>
  );
}

function LangSwitch() {
  const { i18n, t } = useTranslation();
  return (
    <div role="group" aria-label={t('nav.language')} className="flex rounded-full bg-mist p-1">
      {LANGS.map((l) => (
        <button
          key={l.code}
          onClick={() => i18n.changeLanguage(l.code)}
          aria-pressed={i18n.language === l.code}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${i18n.language === l.code ? 'bg-navy text-white' : 'text-navy hover:bg-mist-deep'}`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}

function Header() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  const link = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-full px-3.5 py-2 font-semibold transition-colors ${isActive ? 'bg-mist text-navy' : 'text-ink hover:bg-mist'}`;
  return (
    // Home page: the header floats see-through over the big photo and scrolls away with the page.
    // Other pages: the normal solid header that stays at the top.
    <header
      className={pathname === '/'
        ? 'absolute inset-x-0 top-0 z-40 border-b-[3px] border-gold/80 bg-white/45 backdrop-blur-sm'
        : 'sticky top-0 z-40 border-b-[3px] border-gold bg-paper/95 backdrop-blur'}
    >
      {/* Wide screens: logo and actions on the top row, the menu on its own row below.
          One row did not fit: Tamil menu words alone are about 870 px wide. */}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3">
        <Logo />
        <nav className="-mx-3.5 hidden w-full items-center gap-1 xl:order-last xl:flex" aria-label="Main">
          {NAV.map(([to, key]) => (
            <NavLink key={to} to={to} className={link}>{t(key)}</NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <div className="hidden md:block"><LangSwitch /></div>
          <VolunteerBell />
          <Link to="/donate" className="hidden whitespace-nowrap rounded-full bg-gold px-5 py-2.5 font-semibold text-ink transition-colors hover:bg-gold-deep sm:inline-block">
            {t('nav.help')}
          </Link>
          <button className="rounded-full p-2.5 text-navy hover:bg-mist xl:hidden" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? t('nav.close') : t('nav.menu')} onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <div id="mobile-menu" className="border-t border-mist-deep bg-paper px-5 pb-6 pt-3 xl:hidden">
          <nav className="flex flex-col" aria-label="Mobile">
            {[['/', 'nav.home'], ...NAV, ['/stories', 'nav.stories'], ['/donors', 'nav.donors'], ['/volunteer', 'nav.volunteer'], ['/feedback', 'nav.feedback'], ['/contact', 'nav.contact']].map(([to, key]) => (
              <NavLink key={to} to={to!} end={to === '/'} className={({ isActive }) => `border-b border-mist py-3.5 text-lg font-semibold ${isActive ? 'text-sky' : 'text-ink'}`}>
                {t(key!)}
              </NavLink>
            ))}
          </nav>
          <div className="mt-5 flex flex-col gap-4">
            <LangSwitch />
            <Link to="/donate" className="rounded-full bg-gold px-5 py-3.5 text-center font-semibold text-ink">{t('nav.help')}</Link>
          </div>
        </div>
      )}
    </header>
  );
}

function Footer() {
  const { t } = useTranslation();
  const site = useSite();
  return (
    <footer className="on-dark mt-24 bg-navy text-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1.2fr]">
        <div>
          <p className="font-display text-2xl">{site?.site.name || t('brand')}</p>
          <p className="mt-3 max-w-sm text-white/80">{t('footer.tagline')}</p>
          <p className="mt-3 max-w-sm text-sm text-white/65">{t('footer.notRegistered')}</p>
        </div>
        <nav aria-label="Footer">
          <p className="mb-3 font-semibold">{t('footer.explore')}</p>
          <ul className="space-y-2 text-white/85">
            {[...NAV, ['/stories', 'nav.stories'], ['/donors', 'nav.donors'], ['/volunteer', 'nav.volunteer'], ['/feedback', 'nav.feedback'], ['/contact', 'nav.contact']].map(([to, key]) => (
              <li key={to}><Link className="hover:text-gold" to={to!}>{t(key!)}</Link></li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="mb-3 font-semibold">{t('footer.talk')}</p>
          <ContactButtons variant="dark" />
          <Link to="/donate" className="mt-4 inline-block font-semibold text-gold underline underline-offset-4">{t('nav.help')}</Link>
          <div className="mt-8"><FollowUs variant="dark" /></div>
        </div>
      </div>
      <div className="border-t border-white/15 py-5 text-center text-sm text-white/60">© {new Date().getFullYear()} {t('footer.rights')}</div>
    </footer>
  );
}

export function Layout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-gold focus:px-4 focus:py-2 focus:text-ink">
        {t('nav.skip')}
      </a>
      <Header />
      <main id="main"><Outlet /></main>
      <Footer />
      <AssistantChat />
    </>
  );
}
