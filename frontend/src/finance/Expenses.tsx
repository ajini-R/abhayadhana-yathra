import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { errorText } from '../admin/adminApi';
import { METHOD_LABEL } from '../admin/Donors';
import { Field, Modal, Notice, Spinner, btn, inputCls, useConfirm, useToast } from '../admin/ui';
import { financeApi, useFinanceData } from './financeApi';
import { day, Pager, ProjectFilter, rs, today, useCategories, useProjects } from './shared';
import type { Expense, PaymentMethod } from './types';

type Draft = { amount: string; spentOn: string; categoryId: string; projectId: string; description: string; paidTo: string; method: PaymentMethod };

function ExpenseForm({ expense, onSaved }: { expense: Expense | null; onSaved: () => void }) {
  const toast = useToast();
  const categories = useCategories();
  const projects = useProjects();
  const [f, setF] = useState<Draft>(() => expense
    ? { amount: expense.amount, spentOn: expense.spentOn, categoryId: String(expense.categoryId), projectId: expense.projectId ? String(expense.projectId) : '', description: expense.description, paidTo: expense.paidTo, method: expense.method }
    : { amount: '', spentOn: today(), categoryId: '', projectId: '', description: '', paidTo: '', method: 'cash' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = f.amount.replace(/,/g, '').trim();
    const errs: Record<string, string> = {};
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) errs.amount = 'Enter an amount in rupees, like 1500 or 1500.50';
    if (!f.categoryId) errs.categoryId = 'Choose a category';
    if (f.description.trim().length < 2) errs.description = 'Write what it was for';
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setBusy(true); setError(''); setErrors({});
    const body = { ...f, amount, categoryId: Number(f.categoryId), projectId: f.projectId ? Number(f.projectId) : null };
    try {
      if (expense) await financeApi(`/expenses/${expense.id}`, { method: 'PATCH', body });
      else await financeApi('/expenses', { method: 'POST', body });
      toast(expense ? 'Expense saved' : `Expense of ${rs(amount)} recorded`);
      onSaved();
    } catch (err) {
      setErrors(err instanceof ApiError && err.fields ? err.fields : {});
      setError(errorText(err));
    } finally { setBusy(false); }
  };

  // Hidden categories are not offered for new expenses, but an old expense keeps showing its own.
  const cats = categories.data?.data.filter((c) => c.isActive || String(c.id) === f.categoryId) ?? [];
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="x-amount" label="Amount (rupees)" error={errors.amount}>
          <input id="x-amount" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} className={inputCls} placeholder="1500" />
        </Field>
        <Field id="x-date" label="Date paid" error={errors.spentOn}>
          <input id="x-date" type="date" max={today()} value={f.spentOn} onChange={(e) => set('spentOn', e.target.value)} className={inputCls} />
        </Field>
        <Field id="x-cat" label="Category" error={errors.categoryId}>
          <select id="x-cat" value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)} className={inputCls}>
            <option value="">Choose…</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isActive ? '' : ' (hidden)'}</option>)}
          </select>
        </Field>
        <Field id="x-project" label="For which project?" error={errors.projectId}>
          <select id="x-project" value={f.projectId} onChange={(e) => set('projectId', e.target.value)} className={inputCls}>
            <option value="">General fund (not one project)</option>
            {projects.data?.data.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Field>
      </div>
      <Field id="x-desc" label="What was it for?" error={errors.description}>
        <input id="x-desc" value={f.description} onChange={(e) => set('description', e.target.value)} className={inputCls} maxLength={300} placeholder="20 rice packets for the Sunday round" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="x-paid" label="Paid to (optional)" help="Shop or person" error={errors.paidTo}>
          <input id="x-paid" value={f.paidTo} onChange={(e) => set('paidTo', e.target.value)} className={inputCls} maxLength={120} />
        </Field>
        <Field id="x-method" label="How was it paid?">
          <select id="x-method" value={f.method} onChange={(e) => set('method', e.target.value as PaymentMethod)} className={inputCls}>
            {Object.entries(METHOD_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
      {!expense && <p className="text-sm text-muted">You can add a photo of the receipt after saving.</p>}
      {error && <Notice kind="error">{error}</Notice>}
      <button className={btn.primary} disabled={busy}>{expense ? 'Save changes' : 'Record expense'}</button>
    </form>
  );
}

function Receipt({ expense, onChanged }: { expense: Expense; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [v, setV] = useState(0);
  const upload = async (file?: File) => {
    if (!file) return;
    const form = new FormData();
    form.append('receipt', file);
    setBusy(true); setError('');
    try { await financeApi(`/expenses/${expense.id}/receipt`, { method: 'POST', form }); toast('Receipt saved'); setV((x) => x + 1); onChanged(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await financeApi(`/expenses/${expense.id}/receipt`, { method: 'DELETE' }); toast('Receipt removed'); onChanged(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <div className="mt-6 space-y-3 border-t border-glass-deep pt-5">
      <h3 className="text-lg font-semibold">Receipt</h3>
      {expense.hasReceipt
        ? <a href={`/api/finance/expenses/${expense.id}/receipt?v=${v}`} target="_blank" rel="noreferrer"><img src={`/api/finance/expenses/${expense.id}/receipt?v=${v}`} alt={`Receipt for ${expense.description}`} className="max-h-72 rounded-xl ring-1 ring-glass-deep" /></a>
        : <p className="text-muted">No receipt yet.</p>}
      <div className="flex flex-wrap gap-2">
        <label className={`${btn.quiet} cursor-pointer`}>
          {expense.hasReceipt ? 'Change photo' : 'Add a photo of the receipt'}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {expense.hasReceipt && <button type="button" className={btn.quiet} disabled={busy} onClick={remove}>Remove</button>}
      </div>
      <p className="text-sm text-muted">Private: only the admin and the Treasurer can see receipts.</p>
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}

export default function Expenses() {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [params] = useSearchParams();
  const categories = useCategories();
  const [category, setCategory] = useState('');
  const [project, setProject] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [missing, setMissing] = useState(params.get('receipt') === 'missing');
  const [deleted, setDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Expense | 'new' | null>(null);
  const qs = new URLSearchParams({ limit: '20', page: String(page) });
  if (category) qs.set('category', category);
  if (project) qs.set('project', project);
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (missing) qs.set('receipt', 'missing');
  if (deleted) qs.set('deleted', 'yes');
  const { data, loading, error, reload } = useFinanceData<{ data: Expense[]; meta: { total: number; totalPages: number; totalAmount: string } }>(`/expenses?${qs.toString()}`);
  const filter = (fn: () => void) => { fn(); setPage(1); };
  // The open window shows the latest version of the expense after a change (for example a new receipt).
  const current = open && open !== 'new' ? data?.data.find((x) => x.id === open.id) ?? open : open;

  const remove = async (x: Expense) => {
    if (!(await confirm({ title: `Delete the expense of ${rs(x.amount)}?`, text: 'It is removed from all totals. The record is kept hidden, so you can bring it back with “Show deleted”.', yes: 'Delete', danger: true }))) return;
    try { await financeApi(`/expenses/${x.id}`, { method: 'DELETE' }); toast('Expense deleted. You can bring it back from “Show deleted”.'); reload(); } catch (e) { toast(errorText(e)); }
  };
  const restore = async (x: Expense) => {
    try { await financeApi(`/expenses/${x.id}/restore`, { method: 'POST' }); toast('Expense brought back'); reload(); } catch (e) { toast(errorText(e)); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg" aria-live="polite">{data && <>{deleted ? 'Deleted: ' : ''}<strong>{data.meta.total}</strong> {data.meta.total === 1 ? 'expense' : 'expenses'}, total <strong>{rs(data.meta.totalAmount)}</strong></>}</p>
        <button className={btn.primary} onClick={() => setOpen('new')}>Record an expense</button>
      </div>
      <div className="mb-6 grid gap-3 rounded-3xl bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="e-cat" label="Category">
          <select id="e-cat" value={category} onChange={(e) => filter(() => setCategory(e.target.value))} className={inputCls}>
            <option value="">All</option>
            {categories.data?.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field id="e-project" label="Project"><ProjectFilter id="e-project" value={project} onChange={(v) => filter(() => setProject(v))} /></Field>
        <Field id="e-from" label="From"><input id="e-from" type="date" value={from} onChange={(e) => filter(() => setFrom(e.target.value))} className={inputCls} /></Field>
        <Field id="e-to" label="To"><input id="e-to" type="date" value={to} onChange={(e) => filter(() => setTo(e.target.value))} className={inputCls} /></Field>
        <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={missing} onChange={(e) => filter(() => setMissing(e.target.checked))} className="h-5 w-5 accent-tea" /> Only expenses without a receipt</label>
        <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={deleted} onChange={(e) => filter(() => setDeleted(e.target.checked))} className="h-5 w-5 accent-tea" /> Show deleted expenses (to bring one back)</label>
      </div>
      {loading && !data && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0 ? <Notice>{deleted ? 'No deleted expenses.' : 'No expenses match. Use “Record an expense” after paying for something.'}</Notice> : (
        <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
          {data.data.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4">
              <span className="w-32 shrink-0 text-xl font-semibold">{rs(x.amount)}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{x.description}</span>
                <span className="text-sm text-muted">
                  {day(x.spentOn)} · {x.categoryName} · {x.projectTitle ?? 'General fund'}{x.paidTo ? ` · ${x.paidTo}` : ''} · {METHOD_LABEL[x.method]}
                  {x.recordedBy ? ` · recorded by ${x.recordedBy}` : ''}
                </span>
              </span>
              {!x.hasReceipt && !deleted && <span className="rounded-full bg-glass px-3 py-1 text-sm">No receipt</span>}
              {deleted
                ? <button className={btn.quiet} onClick={() => restore(x)}>Bring back</button>
                : <span className="flex gap-2">
                    <button className={btn.quiet} onClick={() => setOpen(x)} aria-label={`Open the expense of ${rs(x.amount)} on ${day(x.spentOn)}`}>Open</button>
                    <button className={btn.quiet} onClick={() => remove(x)} aria-label={`Delete the expense of ${rs(x.amount)} on ${day(x.spentOn)}`}>Delete</button>
                  </span>}
            </li>
          ))}
        </ul>
      ))}
      <Pager page={page} total={data?.meta.totalPages ?? 1} onPage={setPage} />
      <Modal open={open !== null} onClose={() => setOpen(null)} title={open === 'new' ? 'Record an expense' : 'Expense'}>
        {current === 'new' && <ExpenseForm expense={null} onSaved={() => { setOpen(null); reload(); }} />}
        {current && current !== 'new' && (
          <>
            <ExpenseForm key={current.id} expense={current} onSaved={reload} />
            <Receipt expense={current} onChanged={reload} />
          </>
        )}
      </Modal>
      {dialog}
    </>
  );
}
