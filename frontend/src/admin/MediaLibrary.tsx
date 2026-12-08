import { useState } from 'react';
import { adminApi, errorText } from './adminApi';
import { MediaThumb, UploadForm, VideoForm, mediaLabel } from './MediaTools';
import { useAdminData } from './useAdminData';
import { Field, LangTabs, Modal, Notice, PageTitle, Spinner, btn, filledLangs, inputCls, useConfirm, useToast, type TabLang } from './ui';
import type { AdminMedia, Meta, Tr } from './types';

function EditMedia({ m, onClose, onSaved }: { m: AdminMedia; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [lang, setLang] = useState<TabLang>('en');
  const [alt, setAlt] = useState<Tr>(m.altText);
  const [cap, setCap] = useState<Tr>(m.captionText);
  const [gallery, setGallery] = useState(m.inGallery);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await adminApi(`/media/${m.id}`, { method: 'PATCH', body: { altText: alt, caption: cap, inGallery: gallery } });
      toast('Saved');
      onSaved();
      onClose();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this file?', text: 'It will be removed for good. If a page still uses it, we will tell you.', yes: 'Delete', danger: true }))) return;
    try {
      await adminApi(`/media/${m.id}`, { method: 'DELETE' });
      toast('Deleted');
      onSaved();
      onClose();
    } catch (e) { setError(errorText(e)); }
  };
  return (
    <div className="space-y-5">
      <MediaThumb m={m} className="mx-auto w-48" />
      <LangTabs lang={lang} onChange={setLang} filled={filledLangs([alt, cap])} />
      <Field id="m-alt" label={m.kind === 'image' ? 'What does it show?' : 'Description'} help={lang === 'en' ? 'Required for photos.' : 'Optional. English is shown if empty.'}>
        <input id="m-alt" lang={lang} value={alt[lang] ?? ''} maxLength={300} onChange={(e) => setAlt({ ...alt, [lang]: e.target.value })} className={inputCls} />
      </Field>
      <Field id="m-cap" label="Caption"><input id="m-cap" lang={lang} value={cap[lang] ?? ''} maxLength={500} onChange={(e) => setCap({ ...cap, [lang]: e.target.value })} className={inputCls} /></Field>
      <label className="flex items-start gap-3"><input type="checkbox" checked={gallery} onChange={(e) => setGallery(e.target.checked)} className="mt-1.5 h-5 w-5 accent-tea" />Show in the public gallery</label>
      {error && <p role="alert" className="font-semibold text-hibiscus">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className={btn.primary} onClick={save} disabled={busy}>{busy ? 'Saving' : 'Save changes'}</button>
        <button className={btn.danger} onClick={remove}>Delete</button>
      </div>
      {dialog}
    </div>
  );
}

export default function MediaLibrary() {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useAdminData<{ data: AdminMedia[]; meta: Meta }>(`/media?limit=24&page=${page}`);
  const [editing, setEditing] = useState<AdminMedia | null>(null);
  return (
    <>
      <PageTitle title="Photos & videos" sub="Everything you upload lives here. Use it for the gallery, and pick from it when you write a project, plan or news post." />
      <div className="mb-10 grid gap-5 lg:grid-cols-2"><UploadForm onDone={reload} /><VideoForm onDone={reload} /></div>
      {loading && <Spinner />}
      {error && <Notice kind="error">{error}</Notice>}
      {data && (data.data.length === 0 ? <Notice>No photos yet. Upload your first one above.</Notice> : (
        <>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
            {data.data.map((m) => (
              <li key={m.id}>
                <button onClick={() => setEditing(m)} className="block w-full text-left" aria-label={`Edit ${mediaLabel(m)}`}>
                  <MediaThumb m={m} className="w-full" />
                  <span className="mt-2 block truncate text-sm text-muted">{mediaLabel(m)}</span>
                  {!m.inGallery && <span className="text-sm font-semibold text-lagoon">Not in gallery</span>}
                </button>
              </li>
            ))}
          </ul>
          {data.meta.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-4">
              <button className={btn.quiet} disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button>
              <span>Page {page} of {data.meta.totalPages}</span>
              <button className={btn.quiet} disabled={page >= data.meta.totalPages} onClick={() => setPage(page + 1)}>Older</button>
            </div>
          )}
        </>
      ))}
      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit photo or video">
        {editing && <EditMedia m={editing} onClose={() => setEditing(null)} onSaved={reload} />}
      </Modal>
    </>
  );
}
