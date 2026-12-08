import { useTranslation } from 'react-i18next';
import { Markdown } from '../components/Markdown';
import { useTitle } from '../components/Seo';
import { PageHeader } from '../components/States';
import { useSite } from '../lib/SiteContext';

export default function About() {
  const { t } = useTranslation();
  const site = useSite();
  useTitle(t('about.title'));
  return (
    <>
      <PageHeader title={t('about.title')} />
      <div className="mx-auto max-w-3xl px-5 py-14">
        <Markdown>{site?.site.about || t('about.fallback')}</Markdown>
        <aside className="mt-12 rounded-[2rem] bg-glass p-8">
          <h2 className="text-2xl">{t('about.honestTitle')}</h2>
          <p className="mt-3 text-muted">{t('about.honest')}</p>
        </aside>
      </div>
    </>
  );
}
