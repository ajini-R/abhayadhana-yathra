import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { errorText } from '../admin/adminApi';
import { Field, Notice, Spinner, btn, inputCls, useToast } from '../admin/ui';
import { financeApi, useFinanceData } from './financeApi';
import { day, rs, StatCard, useCategories, useFinanceBase, useFinanceRole, useProjects } from './shared';
import type { BudgetLine, ProjectDetail } from './types';

const STATUS: Record<BudgetLine['status'], { label: string; cls: string }> = {
  ok: { label: 'On track', cls: 'bg-glass text-tea' },
  near: { label: 'Almost used up', cls: 'bg-turmeric text-ink' },
  over: { label: 'Over budget', cls: 'bg-hibiscus text-white' },
  unplanned: { label: 'Not in the budget', cls: 'bg-glass text-tea' },
};

/** A progress bar that always says its number in words too (never colour alone). */
function Progress({ percent, label }: { percent: number; label: string }) {
  return (
    <div>
      <div className="h-3 rounded-full bg-glass" role="progressbar" aria-valuenow={Math.min(percent, 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="h-3 rounded-full bg-[#0E7FA0]" style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <p className="mt-1 text-sm text-muted">{percent}% {label}</p>
    </div>
  );
}

function BudgetEditor({ p, onSaved }: { p: ProjectDetail; onSaved: () => void }) {
  const toast = useToast();
  const categories = useCategories();
  const [goal, setGoal] = useState(p.goal ?? '');
  const [items, setItems] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setGoal(p.goal ?? '');
    setItems(Object.fromEntries(p.budget.filter((b) => b.planned).map((b) => [b.categoryId, b.planned!])));
  }, [p]);
  const valid = (v: string) => /^\d{1,10}(\.\d{1,2})?$/.test(v.replace(/,/g, '').trim()) && Number(v.replace(/,/g, '')) > 0;
  const total = Object.values(items).filter(valid).reduce((a, v) => a + Number(v.replace(/,/g, '')), 0);

  const save = async () => {
    const g = goal.trim();
    if (g && !valid(g)) { setError('The goal must be an amount in rupees, like 100000.'); return; }
    const list = Object.entries(items).filter(([, v]) => v.trim() !== '');
    const bad = list.find(([, v]) => !valid(v));
    if (bad) { setError('Each planned amount must be a number in rupees, or empty.'); return; }
    setBusy(true); setError('');
    try {
      await financeApi(`/projects/${p.id}/budget`, { method: 'PUT', body: { goal: g ? g.replace(/,/g, '') : null, items: list.map(([id, v]) => ({ categoryId: Number(id), amount: v.replace(/,/g, '') })) } });
      toast('Goal and budget saved');
      onSaved();
    } catch (e) { setError(e instanceof ApiError ? errorText(e) : 'Something went wrong.'); } finally { setBusy(false); }
  };

  return (
    <section aria-labelledby="be-h" className="rounded-3xl bg-white p-5">
      <h2 id="be-h" className="text-xl">Goal and budget</h2>
      <p className="mt-1 text-muted">How much this project needs, and how you plan to spend it. Leave a category empty if it is not planned.</p>
      <div className="mt-4 max-w-xs">
        <Field id="b-goal" label="Fundraising goal (rupees)" help="Private: only the admin and the Treasurer see it.">
          <input id="b-goal" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} className={inputCls} placeholder="100000" />
        </Field>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.data?.data.filter((c) => c.isActive || items[c.id]).map((c) => (
          <Field key={c.id} id={`b-${c.id}`} label={c.name}>
            <input id={`b-${c.id}`} inputMode="decimal" value={items[c.id] ?? ''} onChange={(e) => setItems((x) => ({ ...x, [c.id]: e.target.value }))} className={inputCls} placeholder="Not planned" />
          </Field>
        ))}
      </div>
      <p className="mt-3">Planned in total: <strong>{rs(total.toFixed(2))}</strong>{goal && valid(goal) && total > Number(goal.replace(/,/g, '')) ? <span className="ml-2 font-semibold text-hibiscus">More than the goal</span> : null}</p>
      {error && <div className="mt-3"><Notice kind="error">{error}</Notice></div>}
      <button className={`${btn.primary} mt-4`} disabled={busy} onClick={save}>Save goal and budget</button>
    </section>
  );
}

function Detail({ id }: { id: string }) {
  const role = useFinanceRole();
  const base = useFinanceBase();
  const { data, loading, error, reload } = useFinanceData<{ data: ProjectDetail }>(`/projects/${id}`);
  if (loading && !data) return <Spinner />;
  if (error) return <Notice kind="error">{error}</Notice>;
  if (!data) return null;
  const p = data.data;
  return (
    <div className="space-y-6">
      <Link to={`${base}/projects`} className="font-semibold text-lagoon underline">← All projects</Link>
      <h2 className="text-3xl">{p.title}</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Goal" value={p.goal ? rs(p.goal) : 'Not set'} />
        <StatCard label="Raised" value={rs(p.raised)} sub="Donations + other income for this project" tone="in" />
        <StatCard label="Spent" value={rs(p.spent)} tone="out" />
        <StatCard label="Balance" value={rs(p.balance)} sub="Raised − spent" />
      </div>
      {p.percentRaised !== null && <Progress percent={p.percentRaised} label="of the goal raised" />}
      {p.need && (
        <Notice>
          {p.need.reached ? 'The goal is reached.'
            : p.need.ended ? `The end date has passed. ${rs(p.need.missing)} of the goal was not raised.`
            : <>Still needed: <strong>{rs(p.need.missing)}</strong>. To reach the goal by {day(p.endDate)}, that is about <strong>{rs(p.need.perWeek)} per week</strong> for {p.need.weeksLeft} {p.need.weeksLeft === 1 ? 'week' : 'weeks'}.</>}
        </Notice>
      )}
      {!p.need && p.goal && !p.endDate && <p className="text-sm text-muted">Add an end date to the project (Projects page) to see how much is needed per week.</p>}

      <section aria-labelledby="bva-h" className="rounded-3xl bg-white p-5">
        <h2 id="bva-h" className="text-xl">Budget vs actual</h2>
        {p.budget.length === 0 ? <p className="mt-2 text-muted">No budget and no spending yet.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left">
              <thead><tr className="border-b border-glass-deep text-sm text-muted"><th className="py-2">Category</th><th className="py-2 text-right">Planned</th><th className="py-2 text-right">Spent</th><th className="py-2 text-right">Used</th><th className="py-2 pl-4">Status</th></tr></thead>
              <tbody>
                {p.budget.map((b) => (
                  <tr key={b.categoryId} className="border-b border-glass">
                    <td className="py-2 font-semibold">{b.categoryName}</td>
                    <td className="py-2 text-right">{b.planned ? rs(b.planned) : '–'}</td>
                    <td className="py-2 text-right">{rs(b.actual)}</td>
                    <td className="py-2 text-right">{b.percentUsed === null ? '–' : `${b.percentUsed}%`}</td>
                    <td className="py-2 pl-4"><span className={`rounded-full px-3 py-1 text-sm font-semibold ${STATUS[b.status].cls}`}>{STATUS[b.status].label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {role === 'admin'
        ? <BudgetEditor p={p} onSaved={reload} />
        : <p className="text-muted">Only the admin can change the goal and the budget.</p>}
    </div>
  );
}

export default function Projects() {
  const { id } = useParams();
  const projects = useProjects();
  const base = useFinanceBase();
  if (id) return <Detail key={id} id={id} />;
  if (projects.loading && !projects.data) return <Spinner />;
  if (projects.error) return <Notice kind="error">{projects.error}</Notice>;
  const list = projects.data?.data ?? [];
  if (list.length === 0) return <Notice>No projects yet. Add one on the Projects page first.</Notice>;
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {list.map((p) => (
        <li key={p.id}>
          <Link to={`${base}/projects/${p.id}`} className="block rounded-3xl bg-white p-5 hover:ring-2 hover:ring-lagoon">
            <span className="block text-xl font-semibold">{p.title}</span>
            <span className="mt-1 block text-muted">Raised {rs(p.raised)} · spent {rs(p.spent)} · balance <strong className="text-ink">{rs(p.balance)}</strong></span>
            {p.percentRaised !== null
              ? <span className="mt-3 block"><Progress percent={p.percentRaised} label={`of the ${rs(p.goal)} goal`} /></span>
              : <span className="mt-2 block text-sm text-muted">No goal set</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
