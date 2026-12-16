import FinanceArea from '../finance/FinanceArea';
import { PageTitle } from './ui';

/** /admin/finance: the finance area inside the admin layout. */
export default function AdminFinance() {
  return (
    <>
      <div className="no-print"><PageTitle title="Finance" sub="Money in, money out and what is left. Private: only you and the Treasurer can see these pages." /></div>
      <FinanceArea base="/admin/finance" signInLink="/admin/login" />
    </>
  );
}
