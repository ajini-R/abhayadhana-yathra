import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Notice, Spinner } from '../admin/ui';
import { useFinanceData } from './financeApi';
import { PeriodPicker, rs, startOfYear, StatCard, today, useFinanceBase, useProjects } from './shared';
import type { Summary } from './types';

// Colours checked with the chart colour validator (colour-blind safe, readable on white).
const IN = '#0E7FA0';
const OUT = '#C8456B';
const monthName = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en', { month: 'short', year: '2-digit' });
const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

function MoneyTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-white p-3 text-sm shadow-lg ring-1 ring-glass-deep">
      <p className="font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2"><span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />{p.name}: <strong>{rs(String(p.value))}</strong></p>
      ))}
    </div>
  );
}

export default function Overview() {
  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState(today());
  const { data, loading, error } = useFinanceData<{ data: Summary }>(`/summary?from=${from}&to=${to}`);
  const projects = useProjects();
  const base = useFinanceBase();
  const s = data?.data;
  // Recharts needs numbers. We only DRAW with them; every total shown as text comes from the server.
  const monthly = s?.monthly.map((m) => ({ month: monthName(m.month), Income: Number(m.income), Expenses: Number(m.expenses) })) ?? [];
  const maxCategory = Math.max(1, ...(s?.byCategory.map((c) => Number(c.amount)) ?? [1]));

  return (
    <div className="space-y-8">
      <PeriodPicker from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
      {loading && !s && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {s && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Money in (this period)" value={rs(s.income.total)} sub={`Donations ${rs(s.income.donations)} · other ${rs(s.income.other)}`} tone="in" />
            <StatCard label="Money out (this period)" value={rs(s.expenses)} tone="out" />
            <StatCard label="Difference (this period)" value={rs(s.net)} sub={Number(s.net) < 0 ? 'More went out than came in' : 'More came in than went out'} />
            <StatCard label="Money in hand now" value={rs(s.balanceNow)} sub={s.openingBalance ? `Includes the opening balance of ${rs(s.openingBalance.amount)}` : 'No opening balance set yet'} />
          </div>

          {(s.missingReceipts > 0 || s.budgetWarnings.length > 0) && (
            <section aria-labelledby="todo-h" className="rounded-3xl border-2 border-turmeric bg-white p-5">
              <h2 id="todo-h" className="text-xl">Needs attention</h2>
              <ul className="mt-2 list-disc space-y-1 pl-6">
                {s.missingReceipts > 0 && <li><Link to={`${base}/expenses?receipt=missing`} className="text-lagoon underline">{s.missingReceipts} {s.missingReceipts === 1 ? 'expense has' : 'expenses have'} no receipt photo</Link></li>}
                {s.budgetWarnings.map((w) => (
                  <li key={`${w.projectId}-${w.category}`}>
                    <strong>{w.status === 'over' ? 'Over budget' : 'Almost used up'}:</strong> {w.projectTitle}, {w.category}: spent {rs(w.actual)} of {rs(w.planned)}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="month-h" className="rounded-3xl bg-white p-5">
            <h2 id="month-h" className="text-xl">Money in and out, month by month</h2>
            <div className="mt-4 h-72" role="img" aria-label="Bar chart of money in and money out per month. The same numbers are in the table below.">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#E3ECE7" />
                  <XAxis dataKey="month" tickLine={false} axisLine={{ stroke: '#C9DCD2' }} tick={{ fill: '#5B6B64', fontSize: 13 }} />
                  <YAxis tickFormatter={short} tickLine={false} axisLine={false} tick={{ fill: '#5B6B64', fontSize: 13 }} width={48} />
                  <Tooltip content={<MoneyTooltip />} cursor={{ fill: '#EDF4F0' }} />
                  <Legend iconType="square" wrapperStyle={{ fontSize: 14, color: '#10231C' }} />
                  <Bar dataKey="Income" name="Money in" fill={IN} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="Expenses" name="Money out" fill={OUT} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <details className="mt-3">
              <summary className="cursor-pointer font-semibold text-lagoon">Show these numbers as a table</summary>
              <table className="mt-3 w-full text-left">
                <thead><tr className="border-b border-glass-deep"><th className="py-2">Month</th><th className="py-2 text-right">Money in</th><th className="py-2 text-right">Money out</th></tr></thead>
                <tbody>
                  {s.monthly.map((m) => (
                    <tr key={m.month} className="border-b border-glass"><td className="py-1.5">{monthName(m.month)}</td><td className="py-1.5 text-right">{rs(m.income)}</td><td className="py-1.5 text-right">{rs(m.expenses)}</td></tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="cat-h" className="rounded-3xl bg-white p-5">
              <h2 id="cat-h" className="text-xl">Where the money went</h2>
              {s.byCategory.length === 0 ? <p className="mt-3 text-muted">No expenses in this period.</p> : (
                // One measure (amount) per category: plain bars in ONE colour, with the number written next to each.
                <ul className="mt-4 space-y-3">
                  {s.byCategory.map((c) => (
                    <li key={c.categoryId}>
                      <div className="flex justify-between gap-3"><span>{c.name}</span><strong>{rs(c.amount)}</strong></div>
                      <div className="mt-1 h-3 rounded-full bg-glass" aria-hidden="true">
                        <div className="h-3 rounded-full" style={{ width: `${(Number(c.amount) / maxCategory) * 100}%`, background: OUT }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="fc-h" className="rounded-3xl bg-white p-5">
              <h2 id="fc-h" className="text-xl">Looking ahead</h2>
              <dl className="mt-4 space-y-3">
                <div><dt className="text-sm text-muted">Spent in the last 30 days</dt><dd className="text-lg font-semibold">{rs(s.forecast.last30Days)}</dd></div>
                <div><dt className="text-sm text-muted">Average spending per day</dt><dd className="text-lg font-semibold">{rs(s.forecast.perDay)}</dd></div>
                <div>
                  <dt className="text-sm text-muted">At this speed, the money in hand lasts about</dt>
                  <dd className="text-lg font-semibold">{s.forecast.runwayDays === null ? 'No spending in the last 30 days' : `${s.forecast.runwayDays} days`}</dd>
                </div>
              </dl>
              <p className="mt-4 text-sm text-muted">A simple estimate: money in hand ÷ average spending per day. It assumes no new money comes in.</p>
            </section>
          </div>

          <section aria-labelledby="proj-h" className="rounded-3xl bg-white p-5">
            <h2 id="proj-h" className="text-xl">Projects (all time)</h2>
            {projects.data && (projects.data.data.length === 0 ? <p className="mt-3 text-muted">No projects yet.</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left">
                  <thead><tr className="border-b border-glass-deep text-sm text-muted"><th className="py-2">Project</th><th className="py-2 text-right">Goal</th><th className="py-2 text-right">Raised</th><th className="py-2 text-right">Spent</th><th className="py-2 text-right">Balance</th></tr></thead>
                  <tbody>
                    {projects.data.data.map((p) => (
                      <tr key={p.id} className="border-b border-glass">
                        <td className="py-2"><Link to={`${base}/projects/${p.id}`} className="font-semibold text-lagoon underline">{p.title}</Link></td>
                        <td className="py-2 text-right">{p.goal ? rs(p.goal) : '–'}</td>
                        <td className="py-2 text-right">{rs(p.raised)}{p.percentRaised !== null && <span className="block text-sm text-muted">{p.percentRaised}% of goal</span>}</td>
                        <td className="py-2 text-right">{rs(p.spent)}</td>
                        <td className="py-2 text-right font-semibold">{rs(p.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
