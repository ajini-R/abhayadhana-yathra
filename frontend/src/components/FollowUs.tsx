import { useTranslation } from 'react-i18next';
import { socialLinks } from '../lib/social';
import { useSite } from '../lib/SiteContext';
import { BrandIcon } from './BrandIcons';

/** "Follow us" links (Facebook, YouTube, TikTok, Instagram). Hidden until the admin sets at least one. */
export function FollowUs({ variant = 'light', heading = true }: { variant?: 'light' | 'dark'; heading?: boolean }) {
  const { t } = useTranslation();
  const site = useSite();
  const links = socialLinks(site, t);
  if (links.length === 0) return null;
  const tone =
    variant === 'dark'
      ? 'border-white/30 text-white hover:border-gold hover:text-gold'
      : 'border-mist-deep bg-white text-navy hover:border-navy hover:bg-mist';
  return (
    <section aria-labelledby={`follow-${variant}`}>
      {heading ? (
        <h2 id={`follow-${variant}`} className={variant === 'dark' ? 'mb-3 font-body text-base font-semibold' : 'text-2xl'}>{t('follow.title')}</h2>
      ) : (
        <h2 id={`follow-${variant}`} className="sr-only">{t('follow.title')}</h2>
      )}
      {variant === 'light' && heading && <p className="mb-4 mt-1 text-muted">{t('follow.sub')}</p>}
      <ul className="flex flex-wrap gap-2.5">
        {links.map((l) => (
          <li key={l.key}>
            <a href={l.href} target="_blank" rel="noopener noreferrer"
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${tone}`}>
              <BrandIcon name={l.icon} size={18} />
              {l.label}
              <span className="sr-only"> {t('follow.newTab')}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
