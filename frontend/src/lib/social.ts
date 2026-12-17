import type { TFunction } from 'i18next';
import type { BrandIconName } from '../components/BrandIcons';
import type { SiteSettings, SocialKey } from './types';

export interface SocialLink { key: SocialKey; href: string; label: string; icon: BrandIconName }

// Order on the page: the organisation's own accounts first, then the founder's personal ones.
const ORDER: Array<{ key: SocialKey; icon: BrandIconName; site?: string }> = [
  { key: 'facebookPage', icon: 'facebook' },
  { key: 'facebookGroup', icon: 'facebook' },
  { key: 'youtube', icon: 'youtube' },
  { key: 'founderFacebook', icon: 'facebook', site: 'Facebook' },
  { key: 'tiktok', icon: 'tiktok', site: 'TikTok' },
  { key: 'instagram', icon: 'instagram', site: 'Instagram' },
];

/** The "Follow us" links the admin has filled in. The server already checked each link (https, right site). */
export function socialLinks(site: SiteSettings | null | undefined, t: TFunction): SocialLink[] {
  const s = site?.social;
  if (!s) return [];
  const name = site?.contactPerson || t('follow.founder');
  return ORDER.filter((o) => s[o.key]).map((o) => ({
    key: o.key,
    href: s[o.key]!,
    icon: o.icon,
    // Personal accounts say whose they are: "Asanka on TikTok".
    label: o.site ? t('follow.personOn', { name, site: o.site }) : t(`follow.${o.key}` as 'follow.youtube'),
  }));
}

/** Every social link, for places that must only open links the admin approved (the AI assistant). */
export function socialUrls(site: SiteSettings | null | undefined): Set<string> {
  return new Set(Object.values(site?.social ?? {}).filter(Boolean) as string[]);
}
