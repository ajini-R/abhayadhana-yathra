import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ContactButtons } from '../components/ContactButtons';
import { FollowUs } from '../components/FollowUs';
import { useTitle } from '../components/Seo';
import { PageHeader } from '../components/States';
import { contactLinks } from '../lib/contact';
import { useSite } from '../lib/SiteContext';

export default function Contact() {
  const { t } = useTranslation();
  const site = useSite();
  useTitle(t('contact.title'));
  const has = contactLinks(site?.contact, '').length > 0;
  return (
    <>
      <PageHeader title={t('contact.title')} sub={t('contact.sub')} />
      <div className="mx-auto max-w-3xl px-5 py-14">
        {has ? <ContactButtons /> : <p className="text-muted">{t('donate.noContact')}</p>}
        <p className="mt-10"><Link to="/feedback" className="font-semibold text-sky underline underline-offset-4">{t('nav.feedback')}</Link></p>
        <div className="mt-14"><FollowUs /></div>
      </div>
    </>
  );
}
