import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../components/States';
import { useTitle } from '../components/Seo';

export default function NotFound() {
  const { t } = useTranslation();
  useTitle(t('common.notFound'));
  return (
    <div className="mx-auto max-w-lg px-5 py-24 text-center">
      <h1 className="text-4xl">{t('common.notFound')}</h1>
      <p className="mb-8 mt-4 text-muted">{t('common.notFoundText')}</p>
      <ButtonLink to="/">{t('common.goHome')}</ButtonLink>
    </div>
  );
}
