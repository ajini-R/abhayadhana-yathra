/**
 * Show a date-only value like "2026-12-31" in the visitor's language.
 *
 * Why not just `new Date("2026-12-31")`? JavaScript reads that as midnight UTC,
 * so in a time zone behind UTC it becomes the PREVIOUS day. Building the date
 * from its parts keeps it on the right day everywhere.
 */
export function formatDay(ymd: string | null | undefined, lang: string, opts: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' }): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString(lang, opts);
}
