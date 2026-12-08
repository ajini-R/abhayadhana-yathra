import { useState } from 'react';
import { adminApi, errorText } from './adminApi';
import { useAdminData } from './useAdminData';
import { Field, LangTabs, Modal, Notice, PageTitle, Spinner, TrField, btn, filledLangs, inputCls, useConfirm, useToast, type TabLang } from './ui';
import type { ImpactItem, Tr } from './types';

function Form({ item, onSaved, onClose }: { item: ImpactItem | null; onSaved: () => void; onClose: () => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [lang, setLang] = useState<TabLang>('en');
  const [label, setLabel] = useState<Tr>(item?.label ?? {});
  const [value, setValue] = useState(String(item?.value ?? ''));
  const [suffix, setSuffix] = useState(item?.suffix ?? '');
  const [sort, setSort] = useState(String(item?.sortOrder ?? 0));
  const [visible, setVisible] = useState(item?.isVisible ?? true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!label.en?.trim()) return setError('Write what you are counting, in English (for example "Meals shared").');
    const n = Number(value);
    if (value.trim() === '' || !Number.isInteger(n) || n < 0) return setError('The number must be a whole number, 0 or more.');
    setBusy(true);
    setError('');
    const body = { label, value: n, suffix: suffix.trim(), sortOrder: Number(sort) || 0, isVisible: visible };
    try {
      if (item) await adminApi(`/impact/${item.id}`, { method: 'PATCH', body });
      else await adminApi('/impact', { method: 'POST', body });
      toast('Saved');
      onSaved();
      onClose();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!item || !(await confirm({ title: 'Delete this number?', text: 'It will be removed from the home page.', yes: 'Delete', danger: true }))) return;
    try { await adminApi(`/impact/${item.id}`, { method: 'DELETE' }); toast('Deleted'); onSaved(); onClose(); } catch (e) { setError(errorText(e)); }
  };
  return (
    <div className="space-y-5">
      <LangTabs lang={lang} onChange={setLang} filled={filledLangs([label])} />
      <TrField id="label" label="What are you counting?" value={label} onChange={setLabel} lang={lang} max={120} required help='For example "Meals shared" or "Animals treated".' />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="value" label="The number" help="Only real, honest numbers."><input id="value" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} className={inputCls} /></Field>
        <Field id="suffix" label='Add after the number (optional)' help='For example "+" to show "4,200+".'><input id="suffix" maxLength={10} value={suffix} onChange={(e) => setSuffix(e.target.value)} className={inputCls} /></Field>
        <Field id="sort" label="Order" help="Smaller numbers show first."><input id="sort" inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} className={inputCls} /></Field>
      </div>
      <label className="flex items-start gap-3"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="mt-1.5 h-5 w-5 accent-tea" />Show on the home page</label>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex flex-wrap gap-3">
        <button className={btn.primary} disabled={busy} onClick={save}>{busy ? 'Saving' : 'Save'}</button>
        {item && <button className={btn.danger} onClick={remove}>Delete</button>}
      </div>
      {dialog}
    </div>
  );
}

export default function Impact() {
  const { data, loading, error, reload } = useAdminData<{ data: ImpactItem[] }>('/impact');
  const [editing, setEditing] = useState<ImpactItem | 'new' | null>(null);
  return (
    <>
      <PageTitle title="Impact numbers" sub="The big numbers on the home page, like meals shared. They show only after you add them, so nothing is ever made up."
        action={<button className={btn.primary} onClick={() => setEditing('new')}>Add a number</button>} />
      {loading && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0 ? <Notice>No numbers yet. Add one when you have a number you are proud of and can stand behind.</Notice> : (
        <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
          {data.data.map((i) => (
            <li key={i.id}>
              <button onClick={() => setEditing(i)} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-glass">
                <span><span className="block text-lg font-semibold text-tea">{i.label.en || i.label.si || i.label.ta}</span>{!i.isVisible && <span className="text-sm text-muted">Hidden from the website</span>}</span>
                <span className="font-display text-3xl text-tea">{i.value.toLocaleString()}{i.suffix}</span>
              </button>
            </li>
          ))}
        </ul>
      ))}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a number' : 'Edit number'}>
        {editing && <Form item={editing === 'new' ? null : editing} onSaved={reload} onClose={() => setEditing(null)} />}
      </Modal>
    </>
  );
}
