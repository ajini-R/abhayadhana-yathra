import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAdminData } from './useAdminData';
import { KINDS } from './contentConfigs';
import { Badge, Notice, PageTitle, Spinner, btn, inputCls } from './ui';
import type { Meta, Status, Tr } from './types';

interface Row { id: number; status: Status; updatedAt: string; [k: string]: unknown }

export default function ContentList() {
  const { kind: route } = useParams();
  const kind = Object.values(KINDS).find((k) => k.route === route);
  const [status, setStatus] = useState<'' | Status>('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const path = kind ? `/${kind.api}?limit=20&page=${page}${status ? `&status=${status}` : ''}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}` : null;
  const { data, loading, error } = useAdminData<{ data: Row[]; meta: Meta }>(path);
  if (!kind) return <Notice kind="error">This page does not exist.</Notice>;

  const titleOf = (r: Row) => (kind.titleIsTranslated ? (r[kind.titleKey] as Tr)?.en || (r[kind.titleKey] as Tr)?.si || (r[kind.titleKey] as Tr)?.ta : String(r[kind.titleKey] ?? '')) || '(no title)';
  return (
    <>
      <PageTitle title={kind.plural} sub={kind.intro} action={<Link to={`/admin/${kind.route}/new`} className={btn.primary}>Add {kind.singular}</Link>} />
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {([['', 'All'], ['draft', 'Drafts'], ['published', 'Published'], ['archived', 'Archived']] as const).map(([v, l]) => (
            <button key={v} aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}
              className={`rounded-full px-5 py-2.5 font-semibold ${status === v ? 'bg-tea text-white' : 'bg-white text-tea hover:bg-glass-deep'}`}>{l}</button>
          ))}
        </div>
        <label className="min-w-[12rem] flex-1"><span className="sr-only">Search</span>
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search" className={`${inputCls} mt-0`} />
        </label>
      </div>
      {loading && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0 ? <Notice>{q || status ? 'Nothing matches. Try a different filter.' : kind.emptyText}</Notice> : (
        <ul className="divide-y divide-glass-deep overflow-hidden rounded-3xl border border-glass-deep bg-white">
          {data.data.map((r) => (
            <li key={r.id}>
              <Link to={`/admin/${kind.route}/${r.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-glass">
                <span className="min-w-0">
                  <span className="block truncate text-lg font-semibold text-tea">{titleOf(r)}</span>
                  <span className="text-sm text-muted">{kind.subtitleKey && r[kind.subtitleKey] ? `${r[kind.subtitleKey]} · ` : ''}Edited {new Date(r.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </span>
                <Badge status={r.status} />
              </Link>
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
    </>
  );
}
