import { useState } from 'react';
import { useAdminData } from './useAdminData';
import { Notice, PageTitle, Spinner, btn } from './ui';
import type { AuditItem, Meta } from './types';

const NAMES: Record<string, string> = {
  'auth.login': 'signed in', 'auth.password_changed': 'changed the password', 'settings.updated': 'updated site settings',
  'media.uploaded': 'uploaded a photo', 'media.video_added': 'added a video', 'media.updated': 'edited a photo or video', 'media.deleted': 'deleted a photo or video',
  'feedback.published': 'published a story', 'feedback.unpublished': 'removed a story from the website', 'feedback.approved': 'approved a message', 'feedback.rejected': 'rejected a message',
  'feedback.resolved': 'marked a message as done', 'feedback.archived': 'archived a message', 'feedback.edited': 'edited a message note', 'feedback.deleted': 'deleted a message',
  'impact.created': 'added an impact number', 'impact.updated': 'edited an impact number', 'impact.deleted': 'deleted an impact number',
};
function describe(a: string) {
  if (NAMES[a]) return NAMES[a];
  const [thing, verb] = a.split('.');
  const t = thing === 'article' ? 'news post' : thing;
  const v = { created: 'created', updated: 'edited', publish: 'published', unpublish: 'moved to draft', archive: 'archived' }[verb ?? ''] ?? verb;
  return `${v} a ${t}`;
}

export default function Activity() {
  const [page, setPage] = useState(1);
  const { data, loading, error } = useAdminData<{ data: AuditItem[]; meta: Meta }>(`/audit-logs?limit=30&page=${page}`);
  return (
    <>
      <PageTitle title="Activity" sub="A record of what has been changed in the admin area." />
      {loading && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0 ? <Notice>Nothing yet.</Notice> : (
        <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
          {data.data.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <span><strong>{a.adminName ?? 'Someone'}</strong> {describe(a.action)}</span>
              <span className="text-sm text-muted">{new Date(a.createdAt).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      ))}
      {data && data.meta.totalPages > 1 && (
        <div className="mt-8 flex items-center justify-center gap-4">
          <button className={btn.quiet} disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button>
          <span>Page {page} of {data.meta.totalPages}</span>
          <button className={btn.quiet} disabled={page >= data.meta.totalPages} onClick={() => setPage(page + 1)}>Older</button>
        </div>
      )}
    </>
  );
}
