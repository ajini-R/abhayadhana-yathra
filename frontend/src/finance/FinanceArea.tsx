import { NavLink, Route, Routes } from 'react-router-dom';
import { DonationsTab } from '../admin/Donors';
import { Notice, Spinner } from '../admin/ui';
import { useFinanceData } from './financeApi';
import { BaseContext, RoleContext } from './shared';
import Categories from './Categories';
import Expenses from './Expenses';
import IncomePage from './Income';
import Overview from './Overview';
import Projects from './Projects';
import Reports from './Reports';
import type { FinanceRole } from './types';

/**
 * The finance area (Step 9). The SAME screens are used by:
 *   - the admin, inside the admin area at /admin/finance
 *   - the Treasurer, at /finance (they sign in as a volunteer)
 * The server decides what each may do. Here we only hide buttons the server would refuse.
 */
export default function FinanceArea({ base, signInLink }: { base: string; signInLink: string }) {
  const me = useFinanceData<{ data: { name: string; role: FinanceRole } }>('/me');
  if (me.loading && !me.data) return <Spinner />;
  if (me.status === 401) return <Notice>Please <a className="font-semibold text-lagoon underline" href={signInLink}>sign in</a> first.</Notice>;
  if (me.status === 403) return <Notice>Only the admin and the Treasurer can open the finance pages.</Notice>;
  if (me.error || !me.data) return <Notice kind="error">{me.error || 'Could not load the finance pages.'}</Notice>;
  const role = me.data.data.role;

  const tabs: [string, string][] = [
    ['', 'Overview'], ['expenses', 'Expenses'], ['income', 'Other income'], ['donations', 'Donations'],
    ['projects', 'Projects & budgets'], ...(role === 'admin' ? [['categories', 'Categories'] as [string, string]] : []), ['reports', 'Reports'],
  ];
  return (
    <BaseContext.Provider value={base}>
    <RoleContext.Provider value={role}>
      <nav aria-label="Finance" className="no-print mb-8 flex flex-wrap gap-2">
        {tabs.map(([to, label]) => (
          <NavLink key={to} to={to ? `${base}/${to}` : base} end={to === ''}
            className={({ isActive }) => `rounded-full px-5 py-2.5 font-semibold ${isActive ? 'bg-tea text-white' : 'bg-white text-tea hover:bg-glass-deep'}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="income" element={<IncomePage />} />
        <Route path="donations" element={<DonationsTab />} />
        <Route path="projects" element={<Projects />} />
        <Route path="projects/:id" element={<Projects />} />
        <Route path="categories" element={<Categories />} />
        <Route path="reports" element={<Reports />} />
      </Routes>
    </RoleContext.Provider>
    </BaseContext.Provider>
  );
}
