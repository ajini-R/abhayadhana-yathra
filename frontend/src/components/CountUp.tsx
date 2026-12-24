import { useEffect, useRef, useState } from 'react';

/**
 * A number that counts up from 0 to `value` the first time it scrolls into view.
 * - Screen readers hear only the final number (the moving digits are hidden from them).
 * - People who turn on "reduce motion" see the final number straight away.
 */
export function CountUp({ value, suffix = '', duration = 2000, className = '' }: {
  value: number; suffix?: string; duration?: number; className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) {
      setShown(value);
      return;
    }
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 3); // fast at first, gentle at the end
        setShown(Math.round(value * eased));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    observer.observe(el);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [value, duration]);

  return (
    <span ref={ref} className={className}>
      <span aria-hidden="true" className="tabular-nums">{shown.toLocaleString()}{suffix}</span>
      <span className="sr-only">{value.toLocaleString()}{suffix}</span>
    </span>
  );
}
