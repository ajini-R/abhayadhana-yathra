import type { Media } from '../lib/types';

/** Placeholder doorway shown when there is no photo yet. Honest and calm, never a fake picture. */
function Doorway({ tone = 'mist' }: { tone?: 'mist' | 'navy' }) {
  const bg = tone === 'navy' ? 'bg-navy-soft' : 'bg-mist-deep';
  const door = tone === 'navy' ? '#F29F1D' : '#1B1464';
  // The soft outer doorway: white on the navy band (gold at low opacity turned muddy purple there).
  const halo = tone === 'navy' ? '#FFFFFF' : door;
  return (
    <div className={`${bg} flex h-full w-full items-end justify-center`} aria-hidden="true">
      <svg viewBox="0 0 120 150" className="h-3/4 w-3/4" fill="none">
        <path d="M20 150V62a40 40 0 0 1 80 0v88z" fill={halo} opacity={tone === 'navy' ? 0.1 : 0.18} />
        <path d="M38 150V66a22 22 0 0 1 44 0v84z" fill={door} opacity="0.9" />
        <circle cx="60" cy="40" r="5" fill={tone === 'navy' ? '#1B1464' : '#F29F1D'} />
      </svg>
    </div>
  );
}

interface Props {
  media?: Media | null;
  size?: 'medium' | 'large' | 'thumb';
  className?: string;
  small?: boolean;
  tone?: 'mist' | 'navy';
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
