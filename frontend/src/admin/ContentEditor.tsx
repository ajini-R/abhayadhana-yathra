import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ExternalLink } from 'lucide-react';
import { adminApi, errorText } from './adminApi';
import { KINDS, type ContentKind, type PlainDef } from './contentConfigs';
import { MediaPicker } from './MediaPicker';
import { MediaThumb, mediaLabel } from './MediaTools';
import { ProjectTeam } from './ProjectTeam';
import { useAdminData } from './useAdminData';
import { Badge, Field, LangTabs, Notice, PageTitle, Panel, Spinner, TrField, btn, filledLangs, inputCls, useConfirm, useToast, type TabLang } from './ui';
import type { AdminMedia, Status, Tr } from './types';

type Item = { id: number; slug: string; status: Status; cover: AdminMedia | null; gallery?: AdminMedia[]; [k: string]: unknown };

function Editor({ kind, item }: { kind: ContentKind; item: Item | null }) {
  const nav = useNavigate();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [lang, setLang] = useState<TabLang>('en');
  const [tr, setTr] = useState<Record<string, Tr>>(() => Object.fromEntries(kind.tr.map((f) => [f.key, (item?.[f.key] as Tr) ?? {}])));
  const [plain, setPlain] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(kind.plain.map((f) => [f.key, item ? item[f.key] ?? f.default ?? '' : f.default ?? (f.type === 'checkbox' ? false : '')])));
  const [cover, setCover] = useState<AdminMedia | null>(item?.cover ?? null);
  const [gallery, setGallery] = useState<AdminMedia[]>(item?.gallery ?? []);
  const [slug, setSlug] = useState(item?.slug ?? '');
  const [pick, setPick] = useState<'cover' | 'gallery' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const touch = () => setDirty(true);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const filled = useMemo(() => filledLangs(Object.values(tr)), [tr]);
  const status = item?.status ?? 'draft';

  const validate = (): string => {
    for (const f of kind.tr) if (f.required && !tr[f.key]?.en?.trim()) return `Write the ${f.label.toLowerCase()} in English first. Other languages are optional.`;
    for (const f of kind.plain) if (f.required && !String(plain[f.key] ?? '').trim()) return `${f.label.replace(/\?$/, '')} is required.`;
    for (const f of kind.plain) {
      if (f.type !== 'number') continue;
      const raw = String(plain[f.key] ?? '').trim();
      if (raw === '') continue;
      const n = Number(raw);
      if (!Number.isInteger(n) || (f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) {
        return `"${f.label.replace(/ \(.*\)$/, '')}" must be a whole number from ${f.min ?? 0} to ${f.max ?? 'any'}.`;
      }
    }
    // Dates must be in order (the database checks this too).
    if (plain.startDate && plain.endDate && String(plain.endDate) < String(plain.startDate)) return 'The end date cannot be before the start date.';
    return '';
  };
  const buildBody = (extra: Record<string, unknown> = {}) => {
    const body: Record<string, unknown> = { coverMediaId: cover?.id ?? null, mediaIds: gallery.map((g) => g.id), ...extra };
    for (const f of kind.tr) body[f.key] = tr[f.key];
    for (const f of kind.plain) {
      const v = plain[f.key];
      body[f.key] = f.type === 'date' ? (v ? v : null)
        : f.type === 'text' ? String(v ?? '').trim()
          : f.type === 'number' || f.type === 'project' ? (v === '' || v === null || v === undefined ? null : Number(v))
            : v;
    }
    if (item && slug.trim() && slug !== item.slug) body.slug = slug.trim();
    return body;
  };

  /** Save everything; returns the saved item id. */
  const save = async (extra: Record<string, unknown> = {}): Promise<number | null> => {
    const problem = validate();
    if (problem) { setError(problem); return null; }
    setError('');
    const r = item
      ? await adminApi<{ data: Item }>(`/${kind.api}/${item.id}`, { method: 'PATCH', body: buildBody(extra) })
      : await adminApi<{ data: Item }>(`/${kind.api}`, { method: 'POST', body: buildBody(extra) });
    setDirty(false);
    return r.data.id;
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const saveOnly = () => run(async () => {
    const id = await save(item ? {} : { status: 'draft' });
    if (id === null) return;
    toast(item ? 'Saved' : 'Saved as a draft');
    if (!item) nav(`/admin/${kind.route}/${id}`, { replace: true });
    else nav(0);
  });
  const publish = () => run(async () => {
    if (!item) {
      const id = await save({ status: 'published' });
      if (id === null) return;
      toast('Published. It is now on the website.');
      nav(`/admin/${kind.route}/${id}`, { replace: true });
      return;
    }
    const id = await save();
    if (id === null) return;
    await adminApi(`/${kind.api}/${id}/publish`, { method: 'POST' });
    toast('Published. It is now on the website.');
    nav(0);
  });
  const changeStatus = (action: 'unpublish' | 'archive' | 'publish') => run(async () => {
    if (!item) return;
    if (action === 'unpublish' && !(await confirm({ title: 'Move back to draft?', text: 'Visitors will no longer see this on the website. You can publish it again any time.', yes: 'Move to draft' }))) return;
    if (action === 'archive' && !(await confirm({ title: 'Archive this?', text: 'It disappears from the website but is kept here, so you can bring it back later.', yes: 'Archive' }))) return;
    await adminApi(`/${kind.api}/${item.id}/${action}`, { method: 'POST' });
    toast(action === 'publish' ? 'Published' : action === 'archive' ? 'Archived' : 'Moved to draft');
    nav(0);
  });

  const moveGallery = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= gallery.length) return;
    const next = [...gallery];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setGallery(next);
    touch();
  };
  const viewUrl = item && status === 'published' ? (kind.api === 'projects' || kind.api === 'articles' ? `${kind.publicPath}/${item.slug}` : kind.publicPath) : null;
  const heading = item ? `Edit ${kind.singular}` : `Add ${kind.singular}`;

  return (
    <>
      <Link to={`/admin/${kind.route}`} className="mb-4 inline-block font-semibold text-lagoon underline underline-offset-4">Back to {kind.plural.toLowerCase()}</Link>
      <PageTitle title={heading} action={item && <div className="flex items-center gap-3"><Badge status={status} />{viewUrl && <a href={viewUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-lagoon underline underline-offset-4">View on site <ExternalLink size={16} aria-hidden="true" /></a>}</div>} />

      <div className="space-y-6">
        <Panel>
          <div className="mb-5"><LangTabs lang={lang} onChange={setLang} filled={filled} /></div>
          <div className="space-y-5" onChange={touch}>
            {kind.tr.map((f) => (
              <TrField key={f.key} id={f.key} label={f.label} value={tr[f.key] ?? {}} lang={lang} rows={f.rows} max={f.max} required={f.required} help={f.help}
                onChange={(v) => { setTr({ ...tr, [f.key]: v }); touch(); }} />
            ))}
          </div>
        </Panel>

        {kind.plain.length > 0 && (
          <Panel>
            <div className="grid gap-5 sm:grid-cols-2">
              {kind.plain.map((f: PlainDef) => (
                <div key={f.key} className={f.type === 'checkbox' ? 'sm:col-span-2' : ''}>
                  {f.type === 'checkbox' ? (
                    <label className="flex items-start gap-3"><input type="checkbox" checked={!!plain[f.key]} onChange={(e) => { setPlain({ ...plain, [f.key]: e.target.checked }); touch(); }} className="mt-1.5 h-5 w-5 accent-tea" />{f.label}</label>
                  ) : (
                    <Field id={`p-${f.key}`} label={f.label} help={f.help}>
                      {f.type === 'project' ? (
                        <ProjectSelect id={`p-${f.key}`} value={plain[f.key] as number | null} onChange={(v) => { setPlain({ ...plain, [f.key]: v }); touch(); }} />
                      ) : f.type === 'number' ? (
                        <input id={`p-${f.key}`} type="number" inputMode="numeric" min={f.min} max={f.max} step={1} value={String(plain[f.key] ?? '')} onChange={(e) => { setPlain({ ...plain, [f.key]: e.target.value }); touch(); }} className={inputCls} />
                      ) : f.type === 'select' ? (
                        <select id={`p-${f.key}`} value={String(plain[f.key] ?? '')} onChange={(e) => { setPlain({ ...plain, [f.key]: e.target.value }); touch(); }} className={inputCls}>
                          {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : (
                        <input id={`p-${f.key}`} type={f.type === 'date' ? 'date' : 'text'} maxLength={f.max} value={String(plain[f.key] ?? '')} onChange={(e) => { setPlain({ ...plain, [f.key]: e.target.value }); touch(); }} className={inputCls} />
                      )}
                    </Field>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        )}

        {kind.api === 'projects' && (item
          ? <ProjectTeam projectId={item.id} />
          : <Panel><h2 className="text-2xl">Team</h2><p className="mt-1 text-muted">Save the project first. Then you can add volunteers and give them roles here.</p></Panel>)}

        <Panel>
          <h2 className="text-2xl">Cover photo</h2>
          <p className="mb-4 text-muted">The main photo shown on cards and at the top of the page.</p>
          {cover ? (
            <div className="flex flex-wrap items-center gap-4">
              <MediaThumb m={cover} className="w-32" />
              <div className="flex flex-wrap gap-3">
                <button type="button" className={btn.quiet} onClick={() => setPick('cover')}>Change photo</button>
                <button type="button" className={btn.quiet} onClick={() => { setCover(null); touch(); }}>Remove photo</button>
              </div>
            </div>
          ) : <button type="button" className={btn.dark} onClick={() => setPick('cover')}>Choose a cover photo</button>}
          <p className="mt-3 text-sm text-muted">Without a photo, visitors see a calm doorway shape instead.</p>
        </Panel>

        <Panel>
          <h2 className="text-2xl">More photos and videos</h2>
          <p className="mb-4 text-muted">Shown at the bottom of the page. The order here is the order visitors see.</p>
          {gallery.length > 0 && (
            <ul className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {gallery.map((g, i) => (
                <li key={g.id}>
                  <MediaThumb m={g} className="w-full" />
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <button type="button" className="rounded-full p-2 hover:bg-glass disabled:opacity-30" disabled={i === 0} onClick={() => moveGallery(i, -1)} aria-label={`Move ${mediaLabel(g)} earlier`}><ArrowLeft size={18} /></button>
                    <button type="button" className="font-semibold text-hibiscus underline underline-offset-4" onClick={() => { setGallery(gallery.filter((x) => x.id !== g.id)); touch(); }}>Remove</button>
                    <button type="button" className="rounded-full p-2 hover:bg-glass disabled:opacity-30" disabled={i === gallery.length - 1} onClick={() => moveGallery(i, 1)} aria-label={`Move ${mediaLabel(g)} later`}><ArrowRight size={18} /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className={btn.quiet} onClick={() => setPick('gallery')}>{gallery.length ? 'Add or change photos' : 'Choose photos'}</button>
        </Panel>

        {item && (
          <details className="rounded-3xl border border-glass-deep bg-white p-6">
            <summary className="cursor-pointer text-lg font-semibold">Advanced: web address</summary>
            <div className="mt-4"><Field id="slug" label="Web address ending" help="Lowercase letters, numbers and dashes. Changing it breaks old links to this page.">
              <input id="slug" value={slug} onChange={(e) => { setSlug(e.target.value); touch(); }} className={inputCls} /></Field></div>
          </details>
        )}

        {error && <Notice kind="error">{error}</Notice>}

        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-glass-deep bg-glass/95 px-4 py-4 backdrop-blur sm:-mx-8 sm:px-8">
          {status !== 'published' && <button className={btn.primary} disabled={busy} onClick={publish}>{busy ? 'Working' : 'Publish'}</button>}
          <button className={status === 'published' ? btn.primary : btn.dark} disabled={busy} onClick={saveOnly}>{item ? 'Save changes' : 'Save as draft'}</button>
          {item && status === 'published' && <button className={btn.quiet} disabled={busy} onClick={() => changeStatus('unpublish')}>Move back to draft</button>}
          {item && status === 'archived' && <button className={btn.quiet} disabled={busy} onClick={() => changeStatus('unpublish')}>Restore as draft</button>}
          {item && status !== 'archived' && <button className={btn.quiet} disabled={busy} onClick={() => changeStatus('archive')}>Archive</button>}
          {dirty && <span className="text-sm font-semibold text-lagoon">You have unsaved changes</span>}
        </div>
      </div>

      <MediaPicker open={pick === 'cover'} onClose={() => setPick(null)} imagesOnly selected={cover ? [cover] : []} title="Choose a cover photo" onChoose={(m) => { setCover(m[0] ?? null); touch(); }} />
      <MediaPicker open={pick === 'gallery'} onClose={() => setPick(null)} multiple selected={gallery} title="Choose photos and videos" onChoose={(m) => { setGallery(m); touch(); }} />
      {dialog}
    </>
  );
}

/** A dropdown of all projects (for linking a news post to one). */
export function ProjectSelect({ id, value, onChange }: { id: string; value: number | null; onChange: (v: number | null) => void }) {
  const { data, loading } = useAdminData<{ data: { id: number; title: Tr; status: Status }[] }>('/projects?limit=50');
  return (
    <select id={id} value={value ?? ''} disabled={loading} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} className={inputCls}>
      <option value="">Not about a project</option>
      {data?.data.map((p) => <option key={p.id} value={p.id}>{p.title.en}{p.status !== 'published' ? ` (${p.status})` : ''}</option>)}
    </select>
  );
}

export default function ContentEditor() {
  const { kind: route, id } = useParams();
  const kind = Object.values(KINDS).find((k) => k.route === route);
  const isNew = id === 'new';
  const { data, loading, error } = useAdminData<{ data: Item }>(kind && !isNew ? `/${kind.api}/${id}` : null);
  if (!kind) return <Notice kind="error">This page does not exist.</Notice>;
  if (loading) return <Spinner />;
  if (error) return <Notice kind="error">{error}</Notice>;
  return <Editor key={id} kind={kind} item={isNew ? null : data?.data ?? null} />;
}
