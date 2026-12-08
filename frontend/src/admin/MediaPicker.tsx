import { useEffect, useState } from 'react';
import { MediaThumb, UploadForm, mediaLabel } from './MediaTools';
import { useAdminData } from './useAdminData';
import { Modal, Notice, Spinner, btn } from './ui';
import type { AdminMedia, Meta } from './types';

/** Choose photos from the library (or upload a new one). */
export function MediaPicker({ open, onClose, multiple, imagesOnly, selected, onChoose, title }: {
  open: boolean; onClose: () => void; multiple?: boolean; imagesOnly?: boolean; selected: AdminMedia[]; onChoose: (items: AdminMedia[]) => void; title: string;
}) {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useAdminData<{ data: AdminMedia[]; meta: Meta }>(open ? `/media?limit=24&page=${page}` : null);
  const [picked, setPicked] = useState<AdminMedia[]>(selected);
  useEffect(() => { if (open) setPicked(selected); }, [open, selected]);
  const items = (data?.data ?? []).filter((m) => !imagesOnly || m.kind === 'image');
  const isPicked = (m: AdminMedia) => picked.some((p) => p.id === m.id);
  const toggle = (m: AdminMedia) => {
    if (!multiple) return setPicked([m]);
    setPicked(isPicked(m) ? picked.filter((p) => p.id !== m.id) : [...picked, m]);
  };
  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <div className="space-y-6">
        <details className="rounded-3xl"><summary className="cursor-pointer font-semibold text-lagoon underline underline-offset-4">Upload a new photo</summary>
          <div className="mt-3"><UploadForm defaultGallery={false} onDone={(m) => { reload(); toggle(m); }} /></div>
        </details>
        {loading && <Spinner />}
        {error && <Notice kind="error">{error}</Notice>}
        {data && items.length === 0 && <Notice>Nothing here yet. Upload a photo above.</Notice>}
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {items.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => toggle(m)} aria-pressed={isPicked(m)} aria-label={mediaLabel(m)}
                className={`block w-full rounded-2xl p-1 ${isPicked(m) ? 'bg-turmeric' : 'bg-transparent'}`}>
                <MediaThumb m={m} className="w-full" />
              </button>
            </li>
          ))}
        </ul>
        {data && data.meta.totalPages > 1 && (
          <div className="flex items-center justify-center gap-4">
            <button type="button" className={btn.quiet} disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button>
            <span>Page {page} of {data.meta.totalPages}</span>
            <button type="button" className={btn.quiet} disabled={page >= data.meta.totalPages} onClick={() => setPage(page + 1)}>Older</button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-glass-deep pt-5">
          <button type="button" className={btn.dark} onClick={() => { onChoose(picked); onClose(); }}>{multiple ? `Use ${picked.length} selected` : 'Use this photo'}</button>
          <button type="button" className={btn.quiet} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
