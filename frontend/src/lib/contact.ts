import type { SiteSettings } from './types';

export interface ContactLink { kind: 'whatsapp' | 'telegram' | 'email' | 'phone'; href: string }

/** Build the buttons from whatever the admin has filled in. Missing channels simply don't appear. */
export function contactLinks(c: SiteSettings['contact'] | undefined, message: string): ContactLink[] {
  if (!c) return [];
  const text = encodeURIComponent(message);
  const out: ContactLink[] = [];
  if (c.whatsapp) out.push({ kind: 'whatsapp', href: `https://wa.me/${c.whatsapp}?text=${text}` });
  if (c.telegram) out.push({ kind: 'telegram', href: `https://t.me/${c.telegram}` });
  if (c.email) out.push({ kind: 'email', href: `mailto:${c.email}?subject=${encodeURIComponent('Abhayadhana Yathra')}&body=${text}` });
  if (c.phone) out.push({ kind: 'phone', href: `tel:${c.phone.replace(/[^\d+]/g, '')}` });
  return out;
}
