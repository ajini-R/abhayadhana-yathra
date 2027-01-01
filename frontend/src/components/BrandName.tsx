/**
 * The organisation's name. Always shown in Sinhala (as on the banner), whatever language the site is in.
 * lang="si" tells screen readers and the browser that these words are Sinhala.
 */
export const BRAND_SI = 'අභය දාන යාත්‍රා';

export function BrandName({ className = '' }: { className?: string }) {
  return (
    <span lang="si" className={`font-brand font-bold tracking-normal ${className}`}>
      {BRAND_SI}
    </span>
  );
}
