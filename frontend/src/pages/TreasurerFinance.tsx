import { ToastProvider } from '../admin/ui';
import { useTitle } from '../components/Seo';
import FinanceArea from '../finance/FinanceArea';

/**
 * /finance: the Treasurer's finance pages (Step 9). They sign in as a volunteer;
 * the server lets them in only while their position is "Treasurer".
 * These working pages are in English, like the admin area.
 */
export default function TreasurerFinance() {
  useTitle('Finance');
  return (
    <ToastProvider>
      <div className="bg-mist">
        <div className="mx-auto max-w-5xl px-5 py-10">
          <h1 className="no-print font-display text-4xl text-navy">Finance</h1>
          <p className="no-print mb-6 mt-2 text-muted">Private pages for the Treasurer and the admin. Nothing here is shown on the public website.</p>
          <FinanceArea base="/finance" signInLink="/volunteer/login" />
        </div>
      </div>
    </ToastProvider>
  );
}
