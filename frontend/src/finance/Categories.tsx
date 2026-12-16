import { useState, type FormEvent } from 'react';
import { errorText } from '../admin/adminApi';
import { Field, Notice, Spinner, btn, inputCls, useToast } from '../admin/ui';
import { financeApi } from './financeApi';
import { useCategories, useFinanceRole } from './shared';
import type { Category } from './types';

function Row({ c, onChanged }: { c: Category; onChanged: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(c.name);
  const [error, setError] = useState('');
  const save = async (body: Partial<Category>, done: string) => {
    setError('');
    try { await financeApi(`/categories/${c.id}`, { method: 'PATCH', body }); toast(done); onChanged(); } catch (e) { setError(errorText(e)); }
  };
  return (
    <li className="flex flex-wrap items-end gap-3 px-5 py-4">
      <div className="min-w-[12rem] flex-1">
        <Field id={`c-${c.id}`} label={`Name${c.isActive ? '' : ' (hidden)'}`} help={`${c.expenseCount} ${c.expenseCount === 1 ? 'expense' : 'expenses'}`} error={error}>
          <input id={`c-${c.id}`} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} maxLength={60} />
        </Field>
      </div>
      <button className={btn.quiet} disabled={name.trim() === c.name || name.trim().length < 2} onClick={() => save({ name: name.trim() }, 'Category renamed')}>Rename</button>
      <button className={btn.quiet} onClick={() => save({ isActive: !c.isActive }, c.isActive ? 'Hidden. Old expenses keep it.' : 'Shown again')}>{c.isActive ? 'Hide' : 'Show again'}</button>
    </li>
  );
}

export default function Categories() {
  const role = useFinanceRole();
  const toast = useToast();
  const { data, loading, error, reload } = useCategories();
  const [name, setName] = useState('');
  const [addError, setAddError] = useState('');
  if (role !== 'admin') return <Notice>Only the admin can change categories.</Notice>;
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) { setAddError('Use at least 2 characters'); return; }
    setAddError('');
    try { await financeApi('/categories', { method: 'POST', body: { name: name.trim() } }); toast(`Category “${name.trim()}” added`); setName(''); reload(); } catch (err) { setAddError(errorText(err)); }
  };
  return (
    <div className="space-y-6">
      <p className="text-muted">Categories group your spending (for example Food or Transport). A category cannot be deleted, because old expenses need it. Hide it instead: it will not be offered for new expenses.</p>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3 rounded-3xl bg-white p-5" noValidate>
        <div className="min-w-[12rem] flex-1">
          <Field id="c-new" label="New category" error={addError}><input id="c-new" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} maxLength={60} placeholder="Fuel" /></Field>
        </div>
        <button className={btn.primary}>Add category</button>
      </form>
      {loading && !data && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (
        <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
          {data.data.map((c) => <Row key={`${c.id}-${c.name}-${c.isActive}`} c={c} onChanged={reload} />)}
        </ul>
      )}
    </div>
  );
}
