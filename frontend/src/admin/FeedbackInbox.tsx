import { useEffect, useState } from 'react';
import { adminApi, errorText } from './adminApi';
import { useAdminData } from './useAdminData';
import { ProjectSelect } from './ContentEditor';
import { Badge, Field, Modal, Notice, PageTitle, Spinner, btn, inputCls, useConfirm, useToast } from './ui';
import type { FeedbackItem, Meta } from './types';

const TYPE_LABEL = { testimonial: 'Story', suggestion: 'Suggestion', complaint: 'Concern' } as const;
type Author = FeedbackItem['authorType'];
const AUTHOR_LABEL: Record<Author, string> = { visitor: 'Visitor', beneficiary: 'Someone we helped', volunteer: 'Volunteer', donor: 'Donor or supporter' };
const TYPE_HELP = {
  testimonial: 'Someone is sharing their story. It is private until you publish it, and only if they gave permission.',
  suggestion: 'A private suggestion. It never appears on the website.',
  complaint: 'A private concern. It never appears on the website.',
} as const;

function Detail({ f, onChanged, onClose }: { f: FeedbackItem; onChanged: () => void; onClose: () => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [name, setName] = useState(f.displayName ?? '');
  const [rel, setRel] = useState(f.displayRelationship ?? '');
  const [note, setNote] = useState(f.adminNote ?? '');
  const [author, setAuthor] = useState<Author>(f.authorType);
  const [projectId, setProjectId] = useState<number | null>(f.projectId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setName(f.displayName ?? ''); setRel(f.displayRelationship ?? ''); setNote(f.adminNote ?? '');
    setAuthor(f.authorType); setProjectId(f.projectId);
  }, [f]);
  const fields = () => ({ displayName: name || null, displayRelationship: rel || null, adminNote: note || null, authorType: author, projectId });
  const changed = name !== (f.displayName ?? '') || rel !== (f.displayRelationship ?? '') || author !== f.authorType || projectId !== f.projectId;

  const act = async (action: string, done: string, ask?: Parameters<typeof confirm>[0]) => {
    if (ask && !(await confirm(ask))) return;
    setBusy(true);
    setError('');
    try {
      if (action !== 'publish' || changed) {
        await adminApi(`/feedback/${f.id}`, { method: 'PATCH', body: fields() });
      }
      await adminApi(`/feedback/${f.id}/${action}`, { method: 'POST' });
      toast(done);
      onChanged();
      onClose();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const saveNote = async () => {
    setBusy(true);
    setError('');
    try {
      await adminApi(`/feedback/${f.id}`, { method: 'PATCH', body: fields() });
      toast('Saved');
      onChanged();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this message for good?', text: 'Use this when the person asks you to remove their message. It cannot be brought back.', yes: 'Delete forever', danger: true }))) return;
    try {
      await adminApi(`/feedback/${f.id}`, { method: 'DELETE' });
      toast('Deleted');
      onChanged();
      onClose();
    } catch (e) { setError(errorText(e)); }
  };

  const canPublish = f.type === 'testimonial' && f.publicationConsent;
  return (
    <div className="space-y-5">
      <p className="text-muted">{TYPE_HELP[f.type]}</p>
      <blockquote lang={f.language} className="whitespace-pre-line rounded-2xl bg-glass p-5 text-lg">{f.message}</blockquote>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div><dt className="text-sm text-muted">From</dt><dd className="font-semibold">{f.name || 'No name given'}</dd></div>
        <div><dt className="text-sm text-muted">Received</dt><dd className="font-semibold">{new Date(f.createdAt).toLocaleString()}</dd></div>
        <div><dt className="text-sm text-muted">Email</dt><dd className="font-semibold">{f.email ? <a className="text-lagoon underline" href={`mailto:${f.email}`}>{f.email}</a> : 'None'}</dd></div>
        <div><dt className="text-sm text-muted">Phone</dt><dd className="font-semibold">{f.phone ? <a className="text-lagoon underline" href={`tel:${f.phone}`}>{f.phone}</a> : 'None'}</dd></div>
        <div className="sm:col-span-2"><dt className="text-sm text-muted">Wants a reply?</dt><dd className="font-semibold">{f.wantsReply ? (f.email ? 'Yes, please reply by email' : 'Yes, but they gave no email') : 'No'}</dd></div>
      </dl>

      <div className="grid gap-4 rounded-2xl border border-glass-deep p-5 sm:grid-cols-2">
        <Field id="fb-author" label="Who wrote it?" help="They chose this on the form. Change it if it is wrong.">
          <select id="fb-author" value={author} onChange={(e) => setAuthor(e.target.value as Author)} className={inputCls}>
            {Object.entries(AUTHOR_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field id="fb-project" label="About which project?" help="Published stories appear on that project's page.">
          <ProjectSelect id="fb-project" value={projectId} onChange={setProjectId} />
        </Field>
      </div>

      {f.type === 'testimonial' && (
        <div className="space-y-4 rounded-2xl border border-glass-deep p-5">
          <p className="font-semibold">{f.publicationConsent ? 'They allowed you to publish their words.' : 'They did NOT give permission to publish. Keep this private.'}</p>
          {canPublish && (
            <>
              <Field id="dn" label="Name shown on the website"
                help={author === 'beneficiary'
                  ? 'This person was helped by the charity. Never use their real name: write a description such as "A mother from Anuradhapura".'
                  : 'For example "Nimali" or "A supporter from Kandy". Their real name and contact details are never shown.'}>
                <input id="dn" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={inputCls} />
              </Field>
              {f.relationshipConsent
                ? <Field id="dr" label="How they know us (shown, they agreed)"><input id="dr" value={rel} maxLength={80} onChange={(e) => setRel(e.target.value)} className={inputCls} /></Field>
                : <p className="text-sm text-muted">They did not agree to show how they know us, so it will not appear.</p>}
            </>
          )}
        </div>
      )}

      <Field id="note" label="Your private note" help="Only you can see this."><textarea id="note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex flex-wrap gap-3">
        {canPublish && !f.isPublished && <button className={btn.primary} disabled={busy} onClick={() => act('publish', 'Published on the Stories page')}>Publish story</button>}
        {f.isPublished && <button className={btn.quiet} disabled={busy} onClick={() => act('unpublish', 'Removed from the website', { title: 'Remove from the website?', text: 'The story will no longer be visible to visitors.', yes: 'Remove' })}>Remove from website</button>}
        {f.status === 'pending' && f.type === 'testimonial' && !canPublish && <button className={btn.dark} disabled={busy} onClick={() => act('approve', 'Marked as read')}>Mark as read</button>}
        {f.type !== 'testimonial' && f.status !== 'resolved' && <button className={btn.dark} disabled={busy} onClick={() => act('resolve', 'Marked as done')}>Mark as done</button>}
        {f.status !== 'rejected' && !f.isPublished && <button className={btn.quiet} disabled={busy} onClick={() => act('reject', 'Rejected', { title: 'Reject this message?', text: 'It stays here but will never be shown on the website.', yes: 'Reject' })}>Reject</button>}
        {f.status !== 'archived' && <button className={btn.quiet} disabled={busy} onClick={() => act('archive', 'Archived')}>Archive</button>}
        <button className={btn.quiet} disabled={busy} onClick={saveNote}>Save changes</button>
        <button className={btn.danger} onClick={remove}>Delete</button>
      </div>
      {dialog}
    </div>
  );
}

export default function FeedbackInbox() {
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [author, setAuthor] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<FeedbackItem | null>(null);
  const { data, loading, error, reload } = useAdminData<{ data: FeedbackItem[]; meta: Meta }>(
    `/feedback?limit=15&page=${page}${type ? `&type=${type}` : ''}${status ? `&status=${status}` : ''}${author ? `&author=${author}` : ''}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`);
  const chip = (cur: string, set: (v: string) => void, v: string, label: string) => (
    <button key={v} aria-pressed={cur === v} onClick={() => { set(v); setPage(1); }} className={`rounded-full px-5 py-2.5 font-semibold ${cur === v ? 'bg-tea text-white' : 'bg-white text-tea hover:bg-glass-deep'}`}>{label}</button>
  );
  return (
    <>
      <PageTitle title="Feedback" sub={`Messages from visitors. ${data?.meta.pending ? `${data.meta.pending} new.` : 'Nothing new right now.'} Stories can be published only if the person gave permission.`} />
      <div className="mb-6 space-y-3">
        <div role="group" aria-label="Type" className="flex flex-wrap gap-2">{[['', 'All'], ['testimonial', 'Stories'], ['suggestion', 'Suggestions'], ['complaint', 'Concerns']].map(([v, l]) => chip(type, setType, v!, l!))}</div>
        <div role="group" aria-label="Who wrote it" className="flex flex-wrap gap-2">{[['', 'Anyone'], ['beneficiary', 'Someone we helped'], ['volunteer', 'Volunteers'], ['donor', 'Donors'], ['visitor', 'Visitors']].map(([v, l]) => chip(author, setAuthor, v!, l!))}</div>
        <div role="group" aria-label="Status" className="flex flex-wrap gap-2">{[['', 'Any status'], ['pending', 'New'], ['approved', 'Approved'], ['resolved', 'Done'], ['rejected', 'Rejected'], ['archived', 'Archived']].map(([v, l]) => chip(status, setStatus, v!, l!))}</div>
        <label className="block"><span className="sr-only">Search messages</span><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search messages" className={`${inputCls} mt-0 max-w-md`} /></label>
      </div>
      {loading && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0 ? <Notice>No messages here yet. When visitors use the feedback form, they will appear here.</Notice> : (
        <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
          {data.data.map((f) => (
            <li key={f.id}>
              <button onClick={() => setOpen(f)} className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left hover:bg-glass">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-lagoon">{TYPE_LABEL[f.type]} · {AUTHOR_LABEL[f.authorType]}{f.projectTitle ? ` · ${f.projectTitle}` : ''}{f.isPublished ? ' · On the website' : ''}</span>
                  <span className="line-clamp-2 text-lg">{f.message}</span>
                  <span className="text-sm text-muted">{f.name || 'No name'} · {new Date(f.createdAt).toLocaleDateString()}</span>
                </span>
                <Badge status={f.status} />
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
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? TYPE_LABEL[open.type] : ''} wide>
        {open && <Detail f={open} onChanged={reload} onClose={() => setOpen(null)} />}
      </Modal>
    </>
  );
}
