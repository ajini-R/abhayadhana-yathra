import { useEffect, useState } from 'react';
import { adminApi, errorText } from './adminApi';
import { useAdminData } from './useAdminData';
import { Badge, Field, Modal, Notice, PageTitle, Spinner, btn, inputCls, useConfirm, useToast } from './ui';
import type { Meta, VolunteerItem, VolunteerPosition } from './types';

export const POSITION_LABEL: Record<VolunteerPosition, string> = {
  member: 'Member', committee_member: 'Committee member', secretary: 'Secretary', treasurer: 'Treasurer', chairman: 'Chairman',
};
const STATUS_TEXT = { pending: 'Waiting for you', approved: 'Approved', rejected: 'Rejected' } as const;

function Detail({ v, onChanged, onClose }: { v: VolunteerItem; onChanged: () => void; onClose: () => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [position, setPosition] = useState<VolunteerPosition>(v.position);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPosition(v.position); }, [v]);

  const run = async (fn: () => Promise<unknown>, done: string, close = false) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      toast(done);
      onChanged();
      if (close) onClose();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const approve = () => run(() => adminApi(`/volunteers/${v.id}/approve`, { method: 'POST' }), `${v.name} is approved and can now sign in`, true);
  const reject = async () => {
    if (!(await confirm({ title: `Reject ${v.name}?`, text: 'They will not be able to sign in. Their position goes back to Member. You can approve them later if you change your mind.', yes: 'Reject' }))) return;
    await run(() => adminApi(`/volunteers/${v.id}/reject`, { method: 'POST' }), 'Rejected', true);
  };
  const savePosition = () => run(() => adminApi(`/volunteers/${v.id}/position`, { method: 'PATCH', body: { position } }), `${v.name} is now ${POSITION_LABEL[position]}`);
  const remove = async () => {
    if (!(await confirm({ title: `Delete ${v.name} for good?`, text: 'Use this when the person asks you to remove their details. Their account and answers are deleted and cannot be brought back.', yes: 'Delete forever', danger: true }))) return;
    await run(() => adminApi(`/volunteers/${v.id}`, { method: 'DELETE' }), 'Deleted', true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-5">
        {v.hasPhoto
          ? <img src={`/api/admin/volunteers/${v.id}/photo`} alt={`Photo of ${v.name}`} className="h-32 w-32 rounded-full object-cover ring-4 ring-glass-deep" />
          : <span className="flex h-32 w-32 items-center justify-center rounded-full bg-glass text-muted">No photo</span>}
        <p className="max-w-md">
          {v.photoConsent
            ? <><strong>They allowed</strong> their photo and name to be shown on the pages of projects they help with.</>
            : <><strong>They did NOT allow</strong> their photo to be shown on the website. Keep it private.</>}
        </p>
      </div>
      <p className="text-muted">Phone, email and answers are private. They are never shown on the website.</p>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <div><dt className="text-sm text-muted">Status</dt><dd><Badge status={v.status} /></dd></div>
        <div><dt className="text-sm text-muted">Applied</dt><dd className="font-semibold">{new Date(v.createdAt).toLocaleString()}</dd></div>
        <div><dt className="text-sm text-muted">Email</dt><dd className="font-semibold"><a className="text-lagoon underline" href={`mailto:${v.email}`}>{v.email}</a></dd></div>
        <div><dt className="text-sm text-muted">Phone</dt><dd className="font-semibold"><a className="text-lagoon underline" href={`tel:${v.phone}`}>{v.phone}</a></dd></div>
        <div><dt className="text-sm text-muted">Town or city</dt><dd className="font-semibold">{v.city}</dd></div>
        <div><dt className="text-sm text-muted">Usually free</dt><dd className="font-semibold">{v.availability || 'Not given'}</dd></div>
        <div className="sm:col-span-2"><dt className="text-sm text-muted">Skills</dt><dd className="font-semibold">{v.skills || 'Not given'}</dd></div>
      </dl>
      <div>
        <p className="text-sm text-muted">Why they want to help</p>
        <blockquote lang={v.language} className="mt-1 whitespace-pre-line rounded-2xl bg-glass p-5 text-lg">{v.motivation}</blockquote>
      </div>

      {v.status === 'approved' && (
        <div className="space-y-3 rounded-2xl border border-glass-deep p-5">
          <Field id="pos" label="Position in the organisation" help="Only one person can be Chairman, Secretary or Treasurer at a time.">
            <select id="pos" value={position} onChange={(e) => setPosition(e.target.value as VolunteerPosition)} className={inputCls}>
              {Object.entries(POSITION_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <button className={btn.dark} disabled={busy || position === v.position} onClick={savePosition}>Save position</button>
        </div>
      )}

      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex flex-wrap gap-3">
        {v.status !== 'approved' && <button className={btn.primary} disabled={busy} onClick={approve}>Approve</button>}
        {v.status !== 'rejected' && <button className={btn.quiet} disabled={busy} onClick={reject}>Reject</button>}
        <button className={btn.danger} disabled={busy} onClick={remove}>Delete</button>
      </div>
      {dialog}
    </div>
  );
}

export default function Volunteers() {
  const [status, setStatus] = useState('pending');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<VolunteerItem | null>(null);
  const { data, loading, error, reload } = useAdminData<{ data: VolunteerItem[]; meta: Meta }>(
    `/volunteers?limit=15&page=${page}${status ? `&status=${status}` : ''}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`);

  // Keep the open window in step with the list after a change.
  useEffect(() => {
    if (open && data) {
      const fresh = data.data.find((x) => x.id === open.id);
      if (fresh && fresh !== open) setOpen(fresh);
    }
  }, [data, open]);

  const tabs: [string, string][] = [['pending', `Waiting${data?.meta.pending ? ` (${data.meta.pending})` : ''}`], ['approved', 'Approved'], ['rejected', 'Rejected'], ['', 'Everyone']];
  const empty: Record<string, string> = {
    pending: 'Nobody is waiting right now. New applications from the "Become a volunteer" page will appear here.',
    approved: 'No approved volunteers yet.',
    rejected: 'No rejected applications.',
    '': 'No volunteers yet. When people apply on the website, they will appear here.',
  };

  return (
    <>
      <PageTitle title="Volunteers" sub="People who offered to help. Approve them so they can sign in, and give them a position in the organisation." />
      <div className="mb-6 space-y-3">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {tabs.map(([v, l]) => (
            <button key={v} aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}
              className={`rounded-full px-5 py-2.5 font-semibold ${status === v ? 'bg-tea text-white' : 'bg-white text-tea hover:bg-glass-deep'}`}>{l}</button>
          ))}
        </div>
        <label className="block"><span className="sr-only">Search volunteers</span>
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search by name, email, town or skill" className={`${inputCls} mt-0 max-w-md`} />
        </label>
      </div>
      {loading && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0 ? <Notice>{empty[status]}</Notice> : (
        <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
          {data.data.map((v) => (
            <li key={v.id}>
              <button onClick={() => setOpen(v)} className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left hover:bg-glass">
                {v.hasPhoto
                  ? <img src={`/api/admin/volunteers/${v.id}/photo`} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-full object-cover" />
                  : <span aria-hidden="true" className="h-12 w-12 shrink-0 rounded-full bg-glass" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">{v.name}</span>
                  <span className="text-sm text-muted">
                    {v.city}{v.status === 'approved' ? ` · ${POSITION_LABEL[v.position]}` : ''} · applied {new Date(v.createdAt).toLocaleDateString()}
                  </span>
                </span>
                <span className="sr-only">{STATUS_TEXT[v.status]}</span>
                <Badge status={v.status} />
              </button>
            </li>
          ))}
        </ul>
      ))}
      {data && data.meta.totalPages > 1 && (
        <div className="mt-8 flex items-center justify-center gap-4">
          <button className={btn.quiet} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {data.meta.totalPages}</span>
          <button className={btn.quiet} disabled={page >= data.meta.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''} wide>
        {open && <Detail v={open} onChanged={reload} onClose={() => setOpen(null)} />}
      </Modal>
    </>
  );
}
