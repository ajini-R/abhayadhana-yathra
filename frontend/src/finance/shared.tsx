import { createContext, useContext } from 'react';
import { formatDay } from '../lib/date';
import { formatRupees } from '../lib/money';
import { Field, inputCls } from '../admin/ui';
import { useFinanceData } from './financeApi';
import type { Category, FinanceProject, FinanceRole } from './types';

/** Who is using the finance area. The server checks every action again; this only hides buttons. */
export const RoleContext = createContext<FinanceRole>('treasurer');
export const useFinanceRole = () => useContext(RoleContext);

/**
 * Where the finance area lives: "/admin/finance" (admin) or "/finance" (Treasurer).
 * Links use it to build FULL addresses, because inside a "finance/*" route a relative link
 * would be counted from the whole current address and point to the wrong page.
 */
export const BaseContext = createContext('/finance');
export const useFinanceBase = () => useContext(BaseContext);

export const rs = (v: string | null | undefined) => formatRupees(v, 'en') || 'Rs 0';
export const day = (v: string | null | undefined) => formatDay(v, 'en', { year: 'numeric', month: 'short', day: 'numeric' });
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
export const startOfYear = () => `${today().slice(0, 4)}-01-01`;

/** The lists every form needs. */
export function useCategories() {
  return useFinanceData<{ data: Category[] }>('/categories');
}
export function useProjects() {
  return useFinanceData<{ data: FinanceProject[] }>('/projects');
}

export function PeriodPicker({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const y = today().slice(0, 4);
  const presets: [string, string, string][] = [
    ['This year', `${y}-01-01`, today()],
    ['This month', `${today().slice(0, 7)}-01`, today()],
    ['Last year', `${Number(y) - 1}-01-01`, `${Number(y) - 1}-12-31`],
  ];
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field id="p-from" label="From"><input id="p-from" type="date" value={from} max={to} onChange={(e) => e.target.value && onChange(e.target.value, to)} className={inputCls} /></Field>
      <Field id="p-to" label="To"><input id="p-to" type="date" value={to} min={from} onChange={(e) => e.target.value && onChange(from, e.target.value)} className={inputCls} /></Field>
      <div role="group" aria-label="Quick periods" className="flex flex-wrap gap-2 pb-1">
        {presets.map(([label, f, t]) => (
          <button key={label} type="button" aria-pressed={from === f && to === t} onClick={() => onChange(f, t)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${from === f && to === t ? 'bg-tea text-white' : 'bg-white text-tea ring-2 ring-glass-deep hover:bg-glass-deep'}`}>{label}</button>
        ))}
      </div>
    </div>
  );
}

/** Project choice: all, general fund only, or one project. */
export function ProjectFilter({ id, value, onChange, allLabel = 'All' }: { id: string; value: string; onChange: (v: string) => void; allLabel?: string }) {
  const projects = useProjects();
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      <option value="">{allLabel}</option>
      <option value="general">General fund only</option>
      {projects.data?.data.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
    </select>
  );
}

/** A big number card. `tone` adds a small coloured bar on the left, the text itself stays ink. */
export function StatCard({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'in' | 'out' | 'plain' }) {
  const bar = tone === 'in' ? 'bg-[#0E7FA0]' : tone === 'out' ? 'bg-[#C8456B]' : 'bg-glass-deep';
  return (
    <div className="relative overflow-hidden rounded-3xl bg-white p-5 pl-7">
      <span aria-hidden="true" className={`absolute inset-y-4 left-3 w-1.5 rounded-full ${bar}`} />
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl text-ink">{value}</p>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
    </div>
  );
}

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  if (total <= 1) return null;
  return (
    <div className="mt-8 flex items-center justify-center gap-4">
      <button className="rounded-full bg-white px-5 py-2.5 font-semibold text-tea ring-2 ring-glass-deep disabled:opacity-50" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {total}</span>
      <button className="rounded-full bg-white px-5 py-2.5 font-semibold text-tea ring-2 ring-glass-deep disabled:opacity-50" disabled={page >= total} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}
