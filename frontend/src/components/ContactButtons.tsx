import { Mail, MessageCircle, Phone, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { contactLinks } from '../lib/contact';
import { useSite } from '../lib/SiteContext';

const ICONS = { whatsapp: MessageCircle, telegram: Send, email: Mail, phone: Phone } as const;

/** Buttons that open WhatsApp / Telegram / email with a friendly message ready to send. Hidden until the admin sets them. */
export function ContactButtons({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const { t } = useTranslation();
  const site = useSite();
  const links = contactLinks(site?.contact, t('donate.prefill'));
  if (links.length === 0) return null;
  const base = 'inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 font-semibold transition-colors';
  const tone =
    variant === 'dark'
      ? 'bg-turmeric text-ink hover:bg-white'
      : 'bg-tea text-white hover:bg-tea-soft';
  return (
    <ul className="flex flex-wrap gap-3">
      {links.map((l) => {
        const Icon = ICONS[l.kind];
        const external = l.kind === 'whatsapp' || l.kind === 'telegram';
        return (
          <li key={l.kind}>
            <a href={l.href} className={`${base} ${tone}`} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
              <Icon size={20} aria-hidden="true" />
              {t(`donate.${l.kind}`)}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
