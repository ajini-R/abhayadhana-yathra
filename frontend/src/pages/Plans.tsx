import { useTranslation } from 'react-i18next';
import { Journey } from '../components/Journey';
import { useTitle } from '../components/Seo';
import { Empty, ErrorState, Loading, PageHeader } from '../components/States';
import { useApi } from '../lib/useApi';
import type { Paged, Plan } from '../lib/types';

export default function Plans() {
  const { t } = useTranslation();
  useTitle(t('plans.title'));
  const { data, loading, error } = useApi<Paged<Plan>>('/plans?limit=50');
  return (
    <>
      <PageHeader title={t('plans.title')} sub={t('plans.sub')} />
      <div className="mx-auto max-w-5xl px-5 py-14">
        {loading && <Loading />}
        {error && <ErrorState />}
        {data && (data.data.length === 0 ? <Empty text={t('plans.empty')} /> : <Journey plans={data.data} />)}
      </div>
    </>
  );
}
