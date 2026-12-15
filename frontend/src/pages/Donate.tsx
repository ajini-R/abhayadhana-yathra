import { HandHeart, Megaphone, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ContactButtons } from '../components/ContactButtons';
import { useTitle } from '../components/Seo';
import { PageHeader } from '../components/States';
import { contactLinks } from '../lib/contact';
import { useSite } from '../lib/SiteContext';

const ICONS = [HandHeart, Users, Megaphone];

export default function Donate() {
  const { t } = useTranslation();
  const site = useSite();
  useTitle(t('donate.title'));
  const ways = t('donate.ways', { returnObjects: true }) as { title: string; text: string }[];
  const hasContact = contactLinks(site?.contact, '').length > 0;
  return (
    <>
      <PageHeader title={t('donate.title')} sub={t('donate.lead')} />
      <div className="mx-auto max-w-5xl px-5 py-14">
        <p className="max-w-2xl text-lg">{t('donate.body')}</p>
        <h2 className="mb-8 mt-14 text-3xl">{t('donate.waysTitle')}</h2>
        <ul className="grid gap-6 md:grid-cols-3">
          {ways.map((w, i) => {
            const Icon = ICONS[i] ?? HandHeart;
            return (
              <li key={w.title} className="rounded-[2rem] bg-glass p-8">
                <Icon className="text-lagoon" size={32} aria-hidden="true" />
                <h3 className="mt-4 text-2xl">{w.title}</h3>
                <p className="mt-2 text-muted">{w.text}</p>
                {i === 1 && <Link to="/volunteer" className="mt-4 inline-block font-semibold text-lagoon underline underline-offset-4">{t('volunteer.title')}</Link>}
              </li>
            );
          })}
        </ul>
        <section className="on-dark mt-14 rounded-[2.5rem] bg-tea p-8 text-white sm:p-14" aria-labelledby="talk-h">
          <h2 id="talk-h" className="text-3xl">{t('donate.contactTitle')}</h2>
          <div className="mt-6">
            {hasContact ? <ContactButtons variant="dark" /> : (
              <p className="max-w-xl text-white/85">{t('donate.noContact')} <Link to="/feedback" className="font-semibold text-turmeric underline underline-offset-4">{t('nav.feedback')}</Link></p>
            )}
          </div>
          <p className="mt-6 text-sm text-white/70">{t('donate.safe')}</p>
          <Link to="/donors" className="mt-4 inline-block font-semibold text-turmeric underline underline-offset-4">{t('donors.seeAll')}</Link>
        </section>
      </div>
    </>
  );
}
