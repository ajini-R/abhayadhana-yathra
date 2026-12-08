import { useState, type FormEvent } from 'react';
import { adminApi, errorText } from './adminApi';
import { Field, btn, inputCls, useToast } from './ui';
import type { AdminMedia } from './types';

export function mediaLabel(m: AdminMedia) {
  return m.altText.en || m.altText.si || m.altText.ta || m.captionText.en || (m.kind === 'video_embed' ? 'Video' : 'Photo');
}

/** A small preview square for a photo or a video. */
export function MediaThumb({ m, className = '' }: { m: AdminMedia; className?: string }) {
  if (m.kind === 'video_embed') {
    return <div className={`flex aspect-square items-center justify-center rounded-2xl bg-tea p-2 text-center text-sm font-semibold text-white ${className}`}>Video{m.provider ? ` (${m.provider})` : ''}</div>;
  }
  return <img src={m.urls?.thumb} alt={mediaLabel(m)} loading="lazy" className={`aspect-square rounded-2xl object-cover ${className}`} />;
}

/** Upload a photo. Alt text is required so blind visitors know what the photo shows. */
export function UploadForm({ onDone, defaultGallery = true }: { onDone: (m: AdminMedia) => void; defaultGallery?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) return setError('Choose a photo first.');
    if (file.size > 5 * 1024 * 1024) return setError('That photo is bigger than 5 MB. Choose a smaller one.');
    if (!String(fd.get('altEn') ?? '').trim()) return setError('Describe the photo in a few words (this helps people who cannot see it).');
    fd.set('inGallery', fd.get('inGallery') ? 'true' : 'false');
    setBusy(true);
    setError('');
    try {
      const r = await adminApi<{ data: AdminMedia }>('/media', { method: 'POST', form: fd });
      toast('Photo uploaded');
      form.reset();
      onDone(r.data);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4 rounded-3xl bg-glass p-5">
      <h3 className="text-xl">Upload a photo</h3>
      <Field id="up-file" label="Photo" help="JPG, PNG or WebP, up to 5 MB. Location data is removed automatically."><input id="up-file" name="file" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1.5 block w-full" /></Field>
      <Field id="up-alt" label="What does the photo show? (required)" help='For example: "A volunteer feeding a brown puppy".'><input id="up-alt" name="altEn" maxLength={300} className={inputCls} /></Field>
      <Field id="up-cap" label="Caption (optional)"><input id="up-cap" name="captionEn" maxLength={500} className={inputCls} /></Field>
      <button type="button" className="font-semibold text-lagoon underline underline-offset-4" onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Hide' : 'Add'} Sinhala and Tamil descriptions</button>
      {more && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="up-alt-si" label="Description in Sinhala"><input id="up-alt-si" name="altSi" lang="si" className={inputCls} /></Field>
          <Field id="up-alt-ta" label="Description in Tamil"><input id="up-alt-ta" name="altTa" lang="ta" className={inputCls} /></Field>
        </div>
      )}
      <label className="flex items-start gap-3"><input type="checkbox" name="inGallery" defaultChecked={defaultGallery} className="mt-1.5 h-5 w-5 accent-tea" />Show this photo in the public gallery</label>
      {error && <p role="alert" className="font-semibold text-hibiscus">{error}</p>}
      <button type="submit" disabled={busy} className={btn.dark}>{busy ? 'Uploading' : 'Upload photo'}</button>
    </form>
  );
}

/** Add a YouTube or Facebook video by its web address. */
export function VideoForm({ onDone }: { onDone: (m: AdminMedia) => void }) {
  const toast = useToast();
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await adminApi<{ data: AdminMedia }>('/media/video', { method: 'POST', body: { url, caption: { en: caption }, inGallery: true } });
      toast('Video added');
      setUrl('');
      setCaption('');
      onDone(r.data);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4 rounded-3xl bg-glass p-5">
      <h3 className="text-xl">Add a video</h3>
      <Field id="vid-url" label="Video link" help="Paste a YouTube or Facebook video address. The video stays on that site; we only show it."><input id="vid-url" value={url} onChange={(e) => setUrl(e.target.value)} className={inputCls} placeholder="https://www.youtube.com/watch?v=…" /></Field>
      <Field id="vid-cap" label="Caption (optional)"><input id="vid-cap" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={500} className={inputCls} /></Field>
      {error && <p role="alert" className="font-semibold text-hibiscus">{error}</p>}
      <button type="submit" disabled={busy || !url.trim()} className={btn.dark}>{busy ? 'Adding' : 'Add video'}</button>
    </form>
  );
}
