import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Play, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Media } from '../lib/types';

/** Video tile: nothing from YouTube/Facebook loads until the visitor clicks (faster, and more private). */
function VideoTile({ m }: { m: Media }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(false);
  return (
    <div className="aspect-video overflow-hidden rounded-2xl bg-tea">
      {on && m.embedUrl ? (
        <iframe src={m.embedUrl} title={m.alt || t('gallery.playVideo')} className="h-full w-full" allow="encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="no-referrer" />
      ) : (
        <button onClick={() => setOn(true)} className="on-dark flex h-full w-full flex-col items-center justify-center gap-3 text-white hover:bg-tea-soft">
          <span className="rounded-full bg-turmeric p-4 text-ink"><Play aria-hidden="true" /></span>
          <span className="px-4 text-center font-semibold">{m.alt || t('gallery.playVideo')}</span>
        </button>
      )}
      {m.watchUrl && <a href={m.watchUrl} target="_blank" rel="noopener noreferrer" className="sr-only">{t('gallery.watchOn')} {m.provider}</a>}
    </div>
  );
}

function Lightbox({ images, index, onClose, onIndex }: { images: Media[]; index: number; onClose: () => void; onIndex: (i: number) => void }) {
  const { t } = useTranslation();
  const m = images[index]!;
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onIndex((index + 1) % images.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + images.length) % images.length);
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = prevOverflow; };
  }, [index, images.length, onClose, onIndex]);
  const btn = 'rounded-full bg-white/15 p-3 text-white hover:bg-white/30';
  return (
    <div role="dialog" aria-modal="true" aria-label={m.alt} className="on-dark fixed inset-0 z-50 flex flex-col bg-ink/95 p-4">
      <div className="flex justify-end"><button ref={closeRef} onClick={onClose} className={btn} aria-label={t('gallery.close')}><X /></button></div>
      <div className="flex min-h-0 flex-1 items-center justify-between gap-2">
        <button onClick={() => onIndex((index - 1 + images.length) % images.length)} className={btn} aria-label={t('gallery.prev')}><ChevronLeft /></button>
        <figure className="flex h-full min-w-0 flex-1 flex-col items-center justify-center">
          <img src={m.urls?.large} alt={m.alt} className="max-h-[80vh] max-w-full rounded-xl object-contain" />
          {m.caption && <figcaption className="mt-3 max-w-xl text-center text-white/90">{m.caption}</figcaption>}
        </figure>
        <button onClick={() => onIndex((index + 1) % images.length)} className={btn} aria-label={t('gallery.next')}><ChevronRight /></button>
      </div>
    </div>
  );
}

export function MediaGrid({ items }: { items: Media[] }) {
  const { t } = useTranslation();
  const images = items.filter((m) => m.kind === 'image' && m.urls);
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {items.map((m) =>
          m.kind === 'video_embed' ? (
            <li key={m.id} className="col-span-2 md:col-span-1"><VideoTile m={m} /></li>
          ) : (
            <li key={m.id}>
              <button onClick={() => setOpen(images.findIndex((i) => i.id === m.id))} className="block w-full overflow-hidden rounded-2xl" aria-label={m.alt}>
                <img src={m.urls?.thumb} alt={m.alt} width={m.width} height={m.height} loading="lazy" decoding="async" className="aspect-square w-full object-cover transition-transform duration-300 hover:scale-105 motion-reduce:transition-none" />
              </button>
            </li>
          ),
        )}
      </ul>
      {open !== null && images[open] && <Lightbox images={images} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />}
      <span className="sr-only"><ExternalLink size={0} />{t('gallery.title')}</span>
    </>
  );
}
