import { useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { errorText } from '../admin/adminApi';
import { METHOD_LABEL } from '../admin/Donors';
import { Field, Modal, Notice, Spinner, btn, inputCls, useConfirm, useToast } from '../admin/ui';
import { financeApi, useFinanceData } from './financeApi';
import { day, Pager, rs, today, useFinanceRole, useProjects } from './shared';
import type { Income, PaymentMethod } from './types';

type Draft = { kind: Income['kind']; amount: string; receivedOn: string; source: string; projectId: string; method: PaymentMethod; note: string };

function IncomeForm({ item, kind, onSaved }: { item: Income | null; kind: Income['kind']; onSaved: () => void }) {
  const toast = useToast();
  const projects = useProjects();
  const opening = kind === 'opening_balance';
  const [f, setF] = useState<Draft>(() => item
    ? { kind: item.kind, amount: item.amount, receivedOn: item.receivedOn, source: item.source, projectId: item.projectId ? String(item.projectId) : '', method: item.method, note: item.note }
    : { kind, amount: '', receivedOn: today(), source: opening ? 'Money in hand when we started using this system' : '', projectId: '', method: opening ? 'bank_transfer' : 'cash', note: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = f.amount.replace(/,/g, '').trim();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) { setErrors({ amount: 'Enter an amount in rupees, like 1500 or 1500.50' }); return; }
    if (f.source.trim().length < 2) { setErrors({ source: 'Write where the money came from' }); return; }
    setBusy(true); setError(''); setErrors({});
    const body = { ...f, amount, projectId: f.projectId ? Number(f.projectId) : null };
    try {
      if (item) await financeApi(`/income/${item.id}`, { method: 'PATCH', body });
      else await financeApi('/income', { method: 'POST', body });
      toast(opening ? 'Opening balance saved' : `Income of ${rs(amount)} recorded`);
      onSaved();
    } catch (err) {
      setErrors(err instanceof ApiError && err.fields ? err.fields : {});
      setError(errorText(err));
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {opening && <Notice>The opening balance is the money you already had (bank and cash together) on the day you started recording here. Every balance starts from it.</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="i-amount" label="Amount (rupees)" error={errors.amount}>
          <input id="i-amount" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} className={inputCls} />
        </Field>
        <Field id="i-date" label={opening ? 'On which day?' : 'Date received'} error={errors.receivedOn}>
          <input id="i-date" type="date" max={today()} value={f.receivedOn} onChange={(e) => set('receivedOn', e.target.value)} className={inputCls} />
        </Field>
      </div>
      <Field id="i-source" label={opening ? 'Description' : 'Where did it come from?'} help={opening ? undefined : 'For example: “Sale of cakes at the temple fair”'} error={errors.source}>
        <input id="i-source" value={f.source} onChange={(e) => set('source', e.target.value)} className={inputCls} maxLength={200} />
      </Field>
      {!opening && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="i-project" label="For which project?" error={errors.projectId}>
            <select id="i-project" value={f.projectId} onChange={(e) => set('projectId', e.target.value)} className={inputCls}>
              <option value="">General fund (not one project)</option>
              {projects.data?.data.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </Field>
          <Field id="i-method" label="How was it received?">
            <select id="i-method" value={f.method} onChange={(e) => set('method', e.target.value as PaymentMethod)} className={inputCls}>
              {Object.entries(METHOD_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
        </div>
      )}
      <Field id="i-note" label="Note (private, optional)"><input id="i-note" value={f.note} onChange={(e) => set('note', e.target.value)} className={inputCls} maxLength={500} /></Field>
      {error && <Notice kind="error">{error}</Notice>}
      <button className={btn.primary} disabled={busy}>{item ? 'Save changes' : opening ? 'Save opening balance' : 'Record income'}</button>
    </form>
  );
}

export default function IncomePage() {
  const role = useFinanceRole();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [deleted, setDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<{ item: Income | null; kind: Income['kind'] } | null>(null);
  const { data, loading, error, reload } = useFinanceData<{ data: Income[]; meta: { total: number; totalPages: number; totalAmount: string; openingBalance: Income | null } }>(
    `/income?limit=20&page=${page}${deleted ? '&deleted=yes' : ''}`);
  const ob = data?.meta.openingBalance ?? null;
  const rows = data?.data.filter((x) => deleted || x.kind === 'other') ?? [];

  const remove = async (x: Income) => {
    if (!(await confirm({ title: `Delete ${rs(x.amount)} from “${x.source}”?`, text: 'It is removed from all totals. You can bring it back with “Show deleted”.', yes: 'Delete', danger: true }))) return;
    try { await financeApi(`/income/${x.id}`, { method: 'DELETE' }); toast('Deleted. You can bring it back from “Show deleted”.'); reload(); } catch (e) { toast(errorText(e)); }
  };
  const restore = async (x: Income) => {
    try { await financeApi(`/income/${x.id}/restore`, { method: 'POST' }); toast('Brought back'); reload(); } catch (e) { toast(errorText(e)); }
  };

  return (
    <div className="space-y-8">
      <section aria-labelledby="ob-h" className="rounded-3xl bg-white p-5">
        <h2 id="ob-h" className="text-xl">Opening balance</h2>
        {ob
          ? <p className="mt-2 text-lg"><strong>{rs(ob.amount)}</strong> on {day(ob.receivedOn)} <span className="text-muted">· {ob.source}</span></p>
          : <p className="mt-2 text-muted">Not set. Without it, “money in hand” counts only what was recorded here.</p>}
        {role === 'admin'
          ? <div className="mt-3 flex gap-2">
              <button className={btn.dark} onClick={() => setOpen({ item: ob, kind: 'opening_balance' })}>{ob ? 'Change' : 'Set the opening balance'}</button>
              {ob && <button className={btn.quiet} onClick={() => remove(ob)}>Delete</button>}
            </div>
          : <p className="mt-2 text-sm text-muted">Only the admin can change the opening balance.</p>}
      </section>

      <section aria-labelledby="oi-h">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="oi-h" className="text-xl">Other money in</h2>
            <p className="text-muted">Money that is not a donation: sales at events, refunds, bank interest… (Donations have their own tab.)</p>
          </div>
          <button className={btn.primary} onClick={() => setOpen({ item: null, kind: 'other' })}>Record other income</button>
        </div>
        <label className="mb-4 flex items-center gap-2"><input type="checkbox" checked={deleted} onChange={(e) => { setDeleted(e.target.checked); setPage(1); }} className="h-5 w-5 accent-tea" /> Show deleted (to bring one back)</label>
        {loading && !data && <Spinner />}
        {error && <Notice kind="error">{error}</Notice>}
        {data && (rows.length === 0 ? <Notice>{deleted ? 'Nothing deleted.' : 'No other income recorded yet.'}</Notice> : (
          <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
            {rows.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4">
                <span className="w-32 shrink-0 text-xl font-semibold">{rs(x.amount)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{x.kind === 'opening_balance' ? 'Opening balance: ' : ''}{x.source}</span>
                  <span className="text-sm text-muted">{day(x.receivedOn)} · {x.projectTitle ?? 'General fund'} · {METHOD_LABEL[x.method]}{x.note ? ` · ${x.note}` : ''}{x.recordedBy ? ` · recorded by ${x.recordedBy}` : ''}</span>
                </span>
                {deleted
                  ? (x.kind === 'other' || role === 'admin') && <button className={btn.quiet} onClick={() => restore(x)}>Bring back</button>
                  : <span className="flex gap-2">
                      <button className={btn.quiet} onClick={() => setOpen({ item: x, kind: x.kind })}>Edit</button>
                      <button className={btn.quiet} onClick={() => remove(x)}>Delete</button>
                    </span>}
              </li>
            ))}
          </ul>
        ))}
        <Pager page={page} total={data?.meta.totalPages ?? 1} onPage={setPage} />
      </section>
      <Modal open={open !== null} onClose={() => setOpen(null)} title={open?.kind === 'opening_balance' ? 'Opening balance' : open?.item ? 'Edit income' : 'Record other income'}>
        {open && <IncomeForm key={open.item?.id ?? open.kind} item={open.item} kind={open.kind} onSaved={() => { setOpen(null); reload(); }} />}
      </Modal>
      {dialog}
    </div>
  );
}
