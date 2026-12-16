import { useEffect, useState, type FormEvent } from 'react';
import { formatDay } from '../lib/date';
import { formatRupees } from '../lib/money';
import { ApiError } from '../lib/api';
import { adminApi, errorText } from './adminApi';
import { useAdminData } from './useAdminData';
import { financeApi, useFinanceData } from '../finance/financeApi';
import { Field, Modal, Notice, PageTitle, Spinner, btn, inputCls, useConfirm, useToast } from './ui';
import type { DonationItem, DonationMethod, DonorItem, Meta } from './types';

/**
 * Step 8: the admin records donations that were made OUTSIDE the website (the site takes no payments).
 * Two tabs: "Donors" (people, with their consent switches) and "Donations" (every amount, with totals).
 */

export const METHOD_LABEL: Record<DonationMethod, string> = {
  bank_transfer: 'Bank deposit or transfer', online_transfer: 'Online transfer (app)', cash: 'Cash', other: 'Other',
};
const rs = (v: string | null | undefined) => formatRupees(v, 'en');
const day = (v: string | null | undefined) => formatDay(v, 'en', { year: 'numeric', month: 'short', day: 'numeric' });
/** Today in Sri Lanka as YYYY-MM-DD (the default date of a new donation). */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());

function fieldErrors(e: unknown): Record<string, string> {
  return e instanceof ApiError && e.fields ? e.fields : {};
}

function Toggle({ id, checked, onChange, disabled, label, help }: {
  id: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; help: string;
}) {
  return (
    <label htmlFor={id} className={`flex gap-3 rounded-2xl p-3 ${disabled ? 'opacity-50' : 'hover:bg-glass'}`}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-tea" />
      <span><span className="block font-semibold">{label}</span><span className="text-sm text-muted">{help}</span></span>
    </label>
  );
}

// =====================================================================
// Donor form (add and edit)
// =====================================================================
type DonorDraft = {
  name: string; publicName: string; phone: string; email: string; city: string; note: string; publicMessage: string;
  isPublic: boolean; showAmount: boolean; showPhoto: boolean;
};
const emptyDonor: DonorDraft = { name: '', publicName: '', phone: '', email: '', city: '', note: '', publicMessage: '', isPublic: false, showAmount: false, showPhoto: false };
const toDraft = (d: DonorItem): DonorDraft => ({
  name: d.name, publicName: d.publicName ?? '', phone: d.phone ?? '', email: d.email ?? '', city: d.city ?? '', note: d.note,
  publicMessage: d.publicMessage, isPublic: d.isPublic, showAmount: d.showAmount, showPhoto: d.showPhoto,
});

function DonorForm({ donor, onSaved }: { donor: DonorItem | null; onSaved: (d: DonorItem) => void }) {
  const toast = useToast();
  const [f, setF] = useState<DonorDraft>(donor ? toDraft(donor) : emptyDonor);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setF(donor ? toDraft(donor) : emptyDonor); }, [donor]);
  const set = <K extends keyof DonorDraft>(k: K, v: DonorDraft[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.name.trim().length < 2) { setErrors({ name: 'Please enter the donor’s name' }); return; }
    setBusy(true); setError(''); setErrors({});
    try {
      const body = { ...f, showAmount: f.isPublic && f.showAmount, showPhoto: f.isPublic && f.showPhoto };
      const r = donor
        ? await adminApi<{ data: DonorItem }>(`/donors/${donor.id}`, { method: 'PATCH', body })
        : await adminApi<{ data: DonorItem }>('/donors', { method: 'POST', body });
      toast(donor ? 'Donor saved' : `${r.data.name} was added`);
      onSaved(r.data);
    } catch (err) { setErrors(fieldErrors(err)); setError(errorText(err)); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="d-name" label="Name (private)" error={errors.name}>
          <input id="d-name" value={f.name} onChange={(e) => set('name', e.target.value)} className={inputCls} maxLength={120} required />
        </Field>
        <Field id="d-city" label="Town or city (private, optional)" error={errors.city}>
          <input id="d-city" value={f.city} onChange={(e) => set('city', e.target.value)} className={inputCls} maxLength={80} />
        </Field>
        <Field id="d-phone" label="Phone (private, optional)" error={errors.phone}>
          <input id="d-phone" type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} className={inputCls} maxLength={30} />
        </Field>
        <Field id="d-email" label="Email (private, optional)" error={errors.email}>
          <input id="d-email" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} className={inputCls} maxLength={200} />
        </Field>
      </div>
      <Field id="d-note" label="Your note (private, optional)" help="For example: how they like to be contacted. Never shown on the website." error={errors.note}>
        <textarea id="d-note" rows={2} value={f.note} onChange={(e) => set('note', e.target.value)} className={inputCls} maxLength={1000} />
      </Field>

      <fieldset className="rounded-2xl border border-glass-deep p-4">
        <legend className="px-2 font-semibold">What they agreed to show on the website</legend>
        <p className="mb-2 px-3 text-sm text-muted">Ask the donor first. Everything stays private until you tick a box.</p>
        <Toggle id="d-public" checked={f.isPublic} onChange={(v) => set('isPublic', v)}
          label="Show them on the Supporters page" help="Their public name and message appear. Phone, email, town and notes never do." />
        <div className="ml-8 space-y-1">
          <Toggle id="d-amount" checked={f.isPublic && f.showAmount} disabled={!f.isPublic} onChange={(v) => set('showAmount', v)}
            label="Also show how much they gave in total" help="Only the total, never single donations or dates." />
          <Toggle id="d-photo" checked={f.isPublic && f.showPhoto} disabled={!f.isPublic || !donor?.hasPhoto} onChange={(v) => set('showPhoto', v)}
            label="Also show their photo" help={donor?.hasPhoto ? 'The photo you added below.' : 'Save the donor, then add a photo below first.'} />
        </div>
        {errors.showPhoto && <p role="alert" className="mt-2 px-3 text-sm font-semibold text-hibiscus">{errors.showPhoto}</p>}
        {f.isPublic && (
          <div className="mt-3 grid gap-4 px-3">
            <Field id="d-pname" label="Public name (optional)" help="How they want to be shown, for example “The Perera family” or “A well-wisher from Kandy”. Empty means their name." error={errors.publicName}>
              <input id="d-pname" value={f.publicName} onChange={(e) => set('publicName', e.target.value)} className={inputCls} maxLength={120} />
            </Field>
            <Field id="d-msg" label="Their message (optional)" help="Their own words, for example why they give. Shown with their name." error={errors.publicMessage}>
              <textarea id="d-msg" rows={2} value={f.publicMessage} onChange={(e) => set('publicMessage', e.target.value)} className={inputCls} maxLength={500} />
            </Field>
          </div>
        )}
        {donor?.consentAt && <p className="mt-2 px-3 text-sm text-muted">Agreement recorded on {new Date(donor.consentAt).toLocaleDateString()}.</p>}
      </fieldset>

      {error && <Notice kind="error">{error}</Notice>}
      <button className={btn.primary} disabled={busy}>{donor ? 'Save changes' : 'Add donor'}</button>
    </form>
  );
}

function DonorPhoto({ donor, onChanged }: { donor: DonorItem; onChanged: (d: DonorItem) => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState(0); // changes the image address so the browser shows the new photo
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const form = new FormData();
    form.append('photo', file);
    setBusy(true); setError('');
    try {
      const r = await adminApi<{ data: DonorItem }>(`/donors/${donor.id}/photo`, { method: 'POST', form });
      toast('Photo saved. It stays private unless they allowed it.');
      setV((x) => x + 1);
      onChanged(r.data);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Remove this photo?', text: 'The photo file is deleted. If it was shown on the website, it disappears from there too.', yes: 'Remove photo', danger: true }))) return;
    setBusy(true);
    try {
      const r = await adminApi<{ data: DonorItem }>(`/donors/${donor.id}/photo`, { method: 'DELETE' });
      toast('Photo removed');
      onChanged(r.data);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-5">
      {donor.hasPhoto
        ? <img src={`/api/admin/donors/${donor.id}/photo?v=${v}`} alt={`Photo of ${donor.name}`} className="h-28 w-28 rounded-full object-cover ring-4 ring-glass-deep" />
        : <span className="flex h-28 w-28 items-center justify-center rounded-full bg-glass text-center text-sm text-muted">No photo</span>}
      <div className="space-y-2">
        <label className={`${btn.quiet} cursor-pointer`}>
          {donor.hasPhoto ? 'Change photo' : 'Add a photo'}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {donor.hasPhoto && <button type="button" className={`${btn.quiet} ml-2`} disabled={busy} onClick={remove}>Remove</button>}
        <p className="text-sm text-muted">JPEG, PNG or WebP, up to 5 MB. Kept private unless they allowed it.</p>
        {error && <Notice kind="error">{error}</Notice>}
      </div>
      {dialog}
    </div>
  );
}

// =====================================================================
// Donation form (record and edit)
// =====================================================================
type DonationDraft = { donorId: number | null; projectId: number | null; amount: string; donatedOn: string; method: DonationMethod; note: string };

function DonationForm({ donation, fixedDonor, onSaved }: { donation: DonationItem | null; fixedDonor?: DonorItem; onSaved: () => void }) {
  const toast = useToast();
  // Finance routes, so the Treasurer can use this form too (donor NAMES only).
  const donors = useFinanceData<{ data: { id: number; name: string; publicName: string | null }[] }>(fixedDonor ? null : '/options/donors');
  const projects = useFinanceData<{ data: { id: number; title: string; status: string }[] }>('/projects');
  const [f, setF] = useState<DonationDraft>(() => donation
    ? { donorId: donation.donorId, projectId: donation.projectId, amount: donation.amount, donatedOn: donation.donatedOn, method: donation.method, note: donation.note }
    : { donorId: fixedDonor?.id ?? null, projectId: null, amount: '', donatedOn: today(), method: 'bank_transfer', note: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof DonationDraft>(k: K, v: DonationDraft[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // Quick checks in the browser for a friendly message; the server checks everything again.
    const amount = f.amount.replace(/,/g, '').trim();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) { setErrors({ amount: 'Enter an amount in rupees, like 5000 or 5000.50' }); return; }
    if (!f.donatedOn) { setErrors({ donatedOn: 'Choose a date' }); return; }
    setBusy(true); setError(''); setErrors({});
    try {
      const body = { ...f, amount };
      if (donation) await financeApi(`/donations/${donation.id}`, { method: 'PATCH', body });
      else await financeApi('/donations', { method: 'POST', body });
      toast(donation ? 'Donation saved' : `Donation of ${rs(amount)} recorded`);
      onSaved();
    } catch (err) { setErrors(fieldErrors(err)); setError(errorText(err)); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Notice>The website never takes money. Record here what was given to you directly (bank, cash, app), so the numbers stay open and correct.</Notice>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="g-amount" label="Amount (rupees)" error={errors.amount}>
          <input id="g-amount" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} className={inputCls} placeholder="5000" />
        </Field>
        <Field id="g-date" label="Date given" error={errors.donatedOn}>
          <input id="g-date" type="date" max={today()} value={f.donatedOn} onChange={(e) => set('donatedOn', e.target.value)} className={inputCls} />
        </Field>
        {fixedDonor ? (
          <div><p className="font-semibold">Who gave it?</p><p className="mt-3">{fixedDonor.name}</p></div>
        ) : (
          <Field id="g-donor" label="Who gave it?" help="Add new donors in the Donors tab first." error={errors.donorId}>
            <select id="g-donor" value={f.donorId ?? ''} disabled={donors.loading} onChange={(e) => set('donorId', e.target.value ? Number(e.target.value) : null)} className={inputCls}>
              <option value="">Anonymous (no name)</option>
              {donors.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}{d.publicName ? ` (${d.publicName})` : ''}</option>)}
            </select>
          </Field>
        )}
        <Field id="g-project" label="For which project?" error={errors.projectId}>
          <select id="g-project" value={f.projectId ?? ''} disabled={projects.loading} onChange={(e) => set('projectId', e.target.value ? Number(e.target.value) : null)} className={inputCls}>
            <option value="">General fund (not one project)</option>
            {projects.data?.data.map((p) => <option key={p.id} value={p.id}>{p.title}{p.status !== 'published' ? ` (${p.status})` : ''}</option>)}
          </select>
        </Field>
        <Field id="g-method" label="How was it given?" error={errors.method}>
          <select id="g-method" value={f.method} onChange={(e) => set('method', e.target.value as DonationMethod)} className={inputCls}>
            {Object.entries(METHOD_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
      <Field id="g-note" label="Note (private, optional)" help="For example: “for dog food in December”. Never put bank account numbers here." error={errors.note}>
        <input id="g-note" value={f.note} onChange={(e) => set('note', e.target.value)} className={inputCls} maxLength={500} />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <button className={btn.primary} disabled={busy}>{donation ? 'Save changes' : 'Record donation'}</button>
    </form>
  );
}

// =====================================================================
// A list of donations (used in both tabs)
// =====================================================================
function DonationRows({ rows, showDonor, deleted, onEdit, onChanged }: {
  rows: DonationItem[]; showDonor: boolean; deleted?: boolean; onEdit: (d: DonationItem) => void; onChanged: () => void;
}) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [error, setError] = useState('');
  const remove = async (d: DonationItem) => {
    if (!(await confirm({ title: `Delete the donation of ${rs(d.amount)}?`, text: 'It is removed from all totals. The record is kept hidden, so you can bring it back with “Show deleted”.', yes: 'Delete', danger: true }))) return;
    try { await financeApi(`/donations/${d.id}`, { method: 'DELETE' }); toast('Donation deleted. You can bring it back from “Show deleted”.'); onChanged(); } catch (e) { setError(errorText(e)); }
  };
  const restore = async (d: DonationItem) => {
    try { await financeApi(`/donations/${d.id}/restore`, { method: 'POST' }); toast('Donation brought back'); onChanged(); } catch (e) { setError(errorText(e)); }
  };
  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
        {rows.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4">
            <span className="w-32 shrink-0 text-xl font-semibold">{rs(d.amount)}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {showDonor && (d.donorName ?? 'Anonymous')}{showDonor && ' · '}{d.projectTitle ?? 'General fund'}
              </span>
              <span className="text-sm text-muted">
                {day(d.donatedOn)} · {METHOD_LABEL[d.method]}{d.note ? ` · ${d.note}` : ''}{d.recordedBy ? ` · recorded by ${d.recordedBy}` : ''}
              </span>
            </span>
            {deleted
              ? <button className={btn.quiet} onClick={() => restore(d)}>Bring back</button>
              : <span className="flex gap-2">
                  <button className={btn.quiet} onClick={() => onEdit(d)} aria-label={`Edit the donation of ${rs(d.amount)} on ${day(d.donatedOn)}`}>Edit</button>
                  <button className={btn.quiet} onClick={() => remove(d)} aria-label={`Delete the donation of ${rs(d.amount)} on ${day(d.donatedOn)}`}>Delete</button>
                </span>}
          </li>
        ))}
      </ul>
      {dialog}
    </>
  );
}

// =====================================================================
// One donor (opens in a window)
// =====================================================================
function DonorDetail({ id, onChanged, onClose }: { id: number; onChanged: () => void; onClose: () => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const { data, loading, error, reload } = useAdminData<{ data: DonorItem }>(`/donors/${id}`);
  const [giving, setGiving] = useState<DonationItem | 'new' | null>(null);
  const changed = () => { reload(); onChanged(); };
  if (loading && !data) return <Spinner />;
  if (error) return <Notice kind="error">{error}</Notice>;
  if (!data) return null;
  const d = data.data;
  const remove = async () => {
    if (!(await confirm({ title: `Delete ${d.name} for good?`, text: 'Use this when the person asks you to remove their details. Their name, contacts and photo are deleted. Their donations stay in the totals, but become “Anonymous”.', yes: 'Delete forever', danger: true }))) return;
    try { await adminApi(`/donors/${d.id}`, { method: 'DELETE' }); toast('Donor deleted. Their donations are now anonymous.'); onChanged(); onClose(); } catch (e) { toast(errorText(e)); }
  };
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-3">
        <span className={`rounded-full px-4 py-1.5 font-semibold ${d.isPublic ? 'bg-turmeric text-ink' : 'bg-glass text-tea'}`}>{d.isPublic ? 'Shown on the website' : 'Private'}</span>
        <span className="rounded-full bg-glass px-4 py-1.5 font-semibold">Total given: {rs(d.totalGiven)}</span>
        <span className="rounded-full bg-glass px-4 py-1.5">{d.donationCount} {d.donationCount === 1 ? 'donation' : 'donations'}</span>
      </div>
      <DonorPhoto donor={d} onChanged={changed} />
      <DonorForm donor={d} onSaved={changed} />

      <section aria-labelledby="dd-h" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="dd-h" className="text-xl">Their donations</h3>
          <button className={btn.dark} onClick={() => setGiving('new')}>Record a donation from {d.name}</button>
        </div>
        {d.donations && d.donations.length > 0
          ? <DonationRows rows={d.donations} showDonor={false} onEdit={setGiving} onChanged={changed} />
          : <Notice>No donations recorded yet.</Notice>}
        {giving && (
          <div className="rounded-3xl border-2 border-glass-deep p-5">
            <div className="mb-3 flex items-center justify-between"><h4 className="text-lg font-semibold">{giving === 'new' ? 'New donation' : 'Edit donation'}</h4><button className={btn.quiet} onClick={() => setGiving(null)}>Cancel</button></div>
            <DonationForm key={giving === 'new' ? 'new' : giving.id} donation={giving === 'new' ? null : giving} fixedDonor={d} onSaved={() => { setGiving(null); changed(); }} />
          </div>
        )}
      </section>

      <div className="border-t border-glass-deep pt-5">
        <button className={btn.danger} onClick={remove}>Delete this donor</button>
      </div>
      {dialog}
    </div>
  );
}

// =====================================================================
// Tabs
// =====================================================================
function DonorsTab() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const { data, loading, error, reload } = useAdminData<{ data: DonorItem[]; meta: Meta }>(
    `/donors?limit=15&page=${page}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <label className="block flex-1"><span className="sr-only">Search donors</span>
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search by name, phone, email or town" className={`${inputCls} mt-0 max-w-md`} />
        </label>
        <button className={btn.primary} onClick={() => setOpen('new')}>Add a donor</button>
      </div>
      {loading && !data && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0 ? (
        <Notice>{q ? 'Nobody matches that search.' : 'No donors yet. When someone gives, add them here, then record their donation. Anonymous gifts can be recorded in the Donations tab.'}</Notice>
      ) : (
        <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
          {data.data.map((d) => (
            <li key={d.id}>
              <button onClick={() => setOpen(d.id)} className="flex w-full flex-wrap items-center gap-4 px-5 py-4 text-left hover:bg-glass">
                {d.hasPhoto
                  ? <img src={`/api/admin/donors/${d.id}/photo`} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-full object-cover" />
                  : <span aria-hidden="true" className="h-12 w-12 shrink-0 rounded-full bg-glass" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">{d.name}</span>
                  <span className="text-sm text-muted">
                    {d.donationCount} {d.donationCount === 1 ? 'donation' : 'donations'}{d.lastDonationOn ? ` · last on ${day(d.lastDonationOn)}` : ''}
                  </span>
                </span>
                <span className="text-lg font-semibold">{rs(d.totalGiven)}</span>
                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${d.isPublic ? 'bg-turmeric text-ink' : 'bg-glass text-tea'}`}>{d.isPublic ? 'On website' : 'Private'}</span>
              </button>
            </li>
          ))}
        </ul>
      ))}
      <Pager page={page} total={data?.meta.totalPages ?? 1} onPage={setPage} />
      <Modal open={open !== null} onClose={() => setOpen(null)} title={open === 'new' ? 'Add a donor' : 'Donor'} wide>
        {open === 'new' && <DonorForm donor={null} onSaved={(d) => { reload(); setOpen(d.id); }} />}
        {typeof open === 'number' && <DonorDetail id={open} onChanged={reload} onClose={() => setOpen(null)} />}
      </Modal>
    </>
  );
}

/** Used on the admin Donors page and in the finance area (admin and Treasurer). */
export function DonationsTab() {
  const [donor, setDonor] = useState('');
  const [project, setProject] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [deleted, setDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<DonationItem | 'new' | null>(null);
  const donors = useFinanceData<{ data: { id: number; name: string }[] }>('/options/donors');
  const projects = useFinanceData<{ data: { id: number; title: string }[] }>('/projects');
  const qs = new URLSearchParams({ limit: '20', page: String(page) });
  if (donor) qs.set('donor', donor);
  if (project) qs.set('project', project);
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (deleted) qs.set('deleted', 'yes');
  const { data, loading, error, reload } = useFinanceData<{ data: DonationItem[]; meta: Meta & { totalAmount: string } }>(`/donations?${qs.toString()}`);
  const filter = (fn: () => void) => { fn(); setPage(1); };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg" aria-live="polite">
          {data && <>{deleted ? 'Deleted: ' : ''}<strong>{data.meta.total}</strong> {data.meta.total === 1 ? 'donation' : 'donations'}, total <strong>{rs(data.meta.totalAmount)}</strong></>}
        </p>
        <button className={btn.primary} onClick={() => setEdit('new')}>Record a donation</button>
      </div>
      <div className="mb-6 grid gap-3 rounded-3xl bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="f-donor" label="Donor">
          <select id="f-donor" value={donor} onChange={(e) => filter(() => setDonor(e.target.value))} className={inputCls}>
            <option value="">Everyone</option>
            <option value="anonymous">Anonymous only</option>
            {donors.data?.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
        <Field id="f-project" label="Project">
          <select id="f-project" value={project} onChange={(e) => filter(() => setProject(e.target.value))} className={inputCls}>
            <option value="">All</option>
            <option value="general">General fund only</option>
            {projects.data?.data.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Field>
        <Field id="f-from" label="From"><input id="f-from" type="date" value={from} onChange={(e) => filter(() => setFrom(e.target.value))} className={inputCls} /></Field>
        <Field id="f-to" label="To"><input id="f-to" type="date" value={to} onChange={(e) => filter(() => setTo(e.target.value))} className={inputCls} /></Field>
        <label className="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
          <input type="checkbox" checked={deleted} onChange={(e) => filter(() => setDeleted(e.target.checked))} className="h-5 w-5 accent-tea" />
          Show deleted donations (to bring one back)
        </label>
      </div>
      {loading && !data && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0
        ? <Notice>{deleted ? 'No deleted donations.' : 'No donations match. Use “Record a donation” when someone gives.'}</Notice>
        : <DonationRows rows={data.data} showDonor deleted={deleted} onEdit={setEdit} onChanged={reload} />)}
      <Pager page={page} total={data?.meta.totalPages ?? 1} onPage={setPage} />
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === 'new' ? 'Record a donation' : 'Edit donation'}>
        {edit && <DonationForm key={edit === 'new' ? 'new' : edit.id} donation={edit === 'new' ? null : edit} onSaved={() => { setEdit(null); reload(); donors.reload(); }} />}
      </Modal>
    </>
  );
}

function Pager({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  if (total <= 1) return null;
  return (
    <div className="mt-8 flex items-center justify-center gap-4">
      <button className={btn.quiet} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {total}</span>
      <button className={btn.quiet} disabled={page >= total} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export default function Donors() {
  const [tab, setTab] = useState<'donors' | 'donations'>('donors');
  return (
    <>
      <PageTitle title="Donors" sub="Record gifts that people made to you directly. The website itself never takes money. Donors stay private unless they agree to be shown." />
      <div role="tablist" aria-label="Donors or donations" className="mb-6 flex gap-2">
        {([['donors', 'Donors'], ['donations', 'Donations']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-full px-5 py-2.5 font-semibold ${tab === k ? 'bg-tea text-white' : 'bg-white text-tea hover:bg-glass-deep'}`}>{l}</button>
        ))}
      </div>
      <div role="tabpanel">{tab === 'donors' ? <DonorsTab /> : <DonationsTab />}</div>
    </>
  );
}
