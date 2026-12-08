import type { Media } from '../lib/types';

/** Placeholder doorway shown when there is no photo yet. Honest and calm, never a fake picture. */
function Doorway({ tone = 'glass' }: { tone?: 'glass' | 'tea' }) {
  const bg = tone === 'tea' ? 'bg-tea-soft' : 'bg-glass-deep';
  const door = tone === 'tea' ? '#F4B01E' : '#0F3B2F';
  return (
    <div className={`${bg} flex h-full w-full items-end justify-center`} aria-hidden="true">
      <svg viewBox="0 0 120 150" className="h-3/4 w-3/4" fill="none">
        <path d="M20 150V62a40 40 0 0 1 80 0v88z" fill={door} opacity="0.18" />
        <path d="M38 150V66a22 22 0 0 1 44 0v84z" fill={door} opacity="0.9" />
        <circle cx="60" cy="40" r="5" fill={tone === 'tea' ? '#0F3B2F' : '#F4B01E'} />
      </svg>
    </div>
  );
}

interface Props {
  media?: Media | null;
  size?: 'medium' | 'large' | 'thumb';
  className?: string;
  small?: boolean;
  tone?: 'glass' | 'tea';
  priority?: boolean;
}

/** A photo inside an arch (a doorway). Our signature shape. */
export function Arch({ media, size = 'medium', className = '', small, tone, priority }: Props) {
  const shape = small ? 'arch-sm' : 'arch';
  const src = media?.kind === 'image' ? media.urls?.[size] : undefined;
  return (
    <div className={`${shape} relative aspect-[4/5] ${className}`}>
      {src ? (
        <img
          src={src}
          alt={media?.alt ?? ''}
          width={media?.width}
          height={media?.height}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <Doorway tone={tone} />
      )}
    </div>
  );
}

/** A wide photo with soft corners, used for articles and galleries. */
export function Photo({ media, size = 'medium', className = '' }: { media?: Media | null; size?: 'medium' | 'large' | 'thumb'; className?: string }) {
  const src = media?.kind === 'image' ? media.urls?.[size] : undefined;
  if (!src) return null;
  return <img src={src} alt={media?.alt ?? ''} width={media?.width} height={media?.height} loading="lazy" decoding="async" className={`rounded-2xl object-cover ${className}`} />;
}
