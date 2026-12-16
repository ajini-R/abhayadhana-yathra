import { useState } from 'react';
import { Field, Notice, Spinner, btn } from '../admin/ui';
import { useFinanceData } from './financeApi';
import { day, PeriodPicker, ProjectFilter, rs, startOfYear, today } from './shared';
import type { TxnReport } from './types';

const TYPE: Record<string, string> = { donation: 'Donation', income: 'Other income', opening: 'Opening balance', expense: 'Expense' };

/**
 * Reports: the same list three ways.
 *  - on screen (and printable with the browser's Print → "Save as PDF"),
 *  - CSV for Excel,
 *  - a real PDF made by the server.
 * The downloads are plain links: the browser sends the login cookie, and the server checks it.
 */
export default function Reports() {
  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState(today());
  const [project, setProject] = useState('');
  const qs = new URLSearchParams({ from, to });
  if (project) qs.set('project', project);
  const { data, loading, error } = useFinanceData<{ data: TxnReport }>(`/reports/transactions?${qs.toString()}`);
  const r = data?.data;

  return (
    <div className="space-y-6">
      <div className="no-print space-y-4 rounded-3xl bg-white p-5">
        <PeriodPicker from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
        <div className="max-w-sm"><Field id="r-project" label="Project"><ProjectFilter id="r-project" value={project} onChange={setProject} allLabel="All projects and the general fund" /></Field></div>
        <div className="flex flex-wrap gap-3">
          <a className={btn.primary} href={`/api/finance/reports/report.pdf?${qs.toString()}`} download>Download PDF</a>
          <a className={btn.dark} href={`/api/finance/reports/transactions.csv?${qs.toString()}`} download>Download CSV (Excel)</a>
          <button type="button" className={btn.quiet} onClick={() => window.print()}>Print this page</button>
        </div>
      </div>

      {loading && !r && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {r && (
        <article className="print-area rounded-3xl bg-white p-6">
          <h2 className="text-2xl">Abaya Dhana Yathra – finance report</h2>
          <p className="mt-1 text-muted">{day(r.from)} to {day(r.to)} · {r.projectName}</p>
          <p className="mt-3 text-lg">Money in <strong>{rs(r.totalIn)}</strong> · money out <strong>{rs(r.totalOut)}</strong> · difference <strong>{rs(r.net)}</strong></p>
          {r.rows.length === 0 ? <p className="mt-4 text-muted">No records in this period.</p> : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead><tr className="border-b-2 border-glass-deep"><th className="py-2">Date</th><th className="py-2">Type</th><th className="py-2">Description</th><th className="py-2">Project / category</th><th className="py-2 text-right">In</th><th className="py-2 text-right">Out</th></tr></thead>
                <tbody>
                  {r.rows.map((x, i) => (
                    <tr key={i} className="border-b border-glass">
                      <td className="py-1.5 whitespace-nowrap">{x.date}</td><td className="py-1.5">{TYPE[x.type]}</td><td className="py-1.5">{x.description}</td>
                      <td className="py-1.5">{x.project}{x.category ? ` / ${x.category}` : ''}</td>
                      <td className="py-1.5 text-right whitespace-nowrap">{x.moneyIn ? rs(x.moneyIn) : ''}</td><td className="py-1.5 text-right whitespace-nowrap">{x.moneyOut ? rs(x.moneyOut) : ''}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold"><td colSpan={4} className="py-2">Total</td><td className="py-2 text-right">{rs(r.totalIn)}</td><td className="py-2 text-right">{rs(r.totalOut)}</td></tr>
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-4 text-xs text-muted">Private report for the admin and the Treasurer. Deleted records are not included.</p>
        </article>
      )}
    </div>
  );
}
