import VolunteerBell from './VolunteerBell';
import AssistantChat from './AssistantChat';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LANGS } from '../i18n';
import { BrandIcon } from './BrandIcons';
import { socialLinks } from '../lib/social';
import type { SocialKey } from '../lib/types';
import { useSite } from '../lib/SiteContext';
import { BrandName } from './BrandName';

// Main menu (Ajini, 1 Jan 2027): only these four. Shelter, What's next and News are still in the footer.
const NAV = [
  ['/about', 'nav.whoWeAre'],
  ['/projects', 'nav.projects'],
  ['/gallery', 'nav.gallery'],
  ['/volunteer', 'nav.helpUs'],
] as const;

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-3 text-navy">
      {/* The real logo. alt is empty because the site name right next to it already says what the link is. */}
      <img src="/logo-256.webp" alt="" width={48} height={48} className="h-12 w-12 shrink-0" />
      <BrandName className="whitespace-nowrap text-[1.7rem] leading-none" />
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
            {t('nav.donate')}
          </Link>
          <button className="rounded-full p-2.5 text-navy hover:bg-mist xl:hidden" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? t('nav.close') : t('nav.menu')} onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <div id="mobile-menu" className="border-t border-mist-deep bg-paper px-5 pb-6 pt-3 xl:hidden">
          <nav className="flex flex-col" aria-label="Mobile">
            {[['/', 'nav.home'], ...NAV, ['/stories', 'nav.stories'], ['/donors', 'nav.donors'], ['/feedback', 'nav.feedback'], ['/contact', 'nav.contact']].map(([to, key]) => (
              <NavLink key={to} to={to!} end={to === '/'} className={({ isActive }) => `border-b border-mist py-3.5 text-lg font-semibold ${isActive ? 'text-sky' : 'text-ink'}`}>
                {t(key!)}
              </NavLink>
            ))}
          </nav>
          <div className="mt-5 flex flex-col gap-4">
            <LangSwitch />
            <Link to="/donate" className="rounded-full bg-gold px-5 py-3.5 text-center font-semibold text-ink">{t('nav.donate')}</Link>
          </div>
        </div>
      )}
    </header>
  );
}

// Footer link groups (WFP style): a gold heading, then plain links under it.
const FOOTER_COLUMNS = [
  ['footer.whoWeAre', [['/about', 'nav.about'], ['/donors', 'nav.donors'], ['/stories', 'nav.stories']]],
  ['footer.ourWork', [['/projects', 'nav.projects'], ['/shelter', 'nav.shelter'], ['/plans', 'nav.plans'], ['/gallery', 'nav.gallery'], ['/news', 'nav.news']]],
  ['footer.getInvolved', [['/donate', 'nav.help'], ['/volunteer', 'nav.volunteer'], ['/feedback', 'nav.feedback'], ['/contact', 'nav.contact']]],
] as const;

const FOOTER_SOCIAL: SocialKey[] = ['facebookPage', 'youtube', 'tiktok', 'instagram'];

function Footer() {
  const { t } = useTranslation();
  // Footer icons: only the Facebook page, YouTube, and Asanka's TikTok and Instagram (all six stay on the Contact page).
  const links = socialLinks(useSite(), t).filter((l) => FOOTER_SOCIAL.includes(l.key));
  return (
    <footer className="on-dark mt-24 bg-navy text-white">
      <div className="mx-auto max-w-6xl px-5 py-14">
        {/* Top: three columns of links */}
        <nav aria-label="Footer" className="grid gap-10 sm:grid-cols-3">
          {FOOTER_COLUMNS.map(([heading, items]) => (
            <div key={heading}>
              <h2 className="font-body text-lg font-bold uppercase tracking-wide text-gold">{t(heading)}</h2>
              <ul className="mt-4 space-y-3 text-white/90">
                {items.map(([to, key]) => (
                  <li key={to}><Link className="hover:text-gold hover:underline underline-offset-4" to={to}>{t(key)}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Bottom: logo and name | follow us icons | donate button */}
        <div className="mt-14 grid items-center gap-10 border-t border-white/15 pt-10 md:grid-cols-3">
          <div className="flex items-center gap-4">
            <img src="/logo-256.webp" alt="" width={72} height={72} className="h-[72px] w-[72px] shrink-0 rounded-full bg-white" />
            <div>
              <p><BrandName className="text-[1.9rem] leading-none" /></p>
              <p className="mt-2 text-sm text-white/75">{t('footer.tagline')}</p>
            </div>
          </div>
          {links.length > 0 && (
            <div className="md:justify-self-center">
              <h2 className="font-body text-xl font-bold">{t('follow.title')}</h2>
              <ul className="mt-4 flex flex-wrap gap-3">
                {links.map((l) => (
                  <li key={l.key}>
                    {/* Icon only; the name is still read out by screen readers and shown on hover. */}
                    <a href={l.href} target="_blank" rel="noopener noreferrer" title={l.label}
                      className="grid h-11 w-11 place-items-center rounded-lg text-white transition-colors hover:bg-white/10 hover:text-gold">
                      <BrandIcon name={l.icon} size={30} />
                      <span className="sr-only">{l.label} {t('follow.newTab')}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="md:justify-self-end">
            <h2 className="font-body text-xl font-bold">{t('footer.support')}</h2>
            <Link to="/donate" className="mt-4 inline-block rounded-xl bg-gold px-10 py-4 text-2xl font-extrabold uppercase text-ink transition-colors hover:bg-gold-deep">
              {t('footer.donate')}
            </Link>
          </div>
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
