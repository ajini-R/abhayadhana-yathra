/**
 * Show an amount of Sri Lankan rupees, like "Rs 5,000" or "Rs 2,500.50".
 *
 * The API sends money as TEXT ("2500.50"), because the database adds it up exactly.
 * Turning it into a number here is fine: we only DISPLAY it, we never add amounts in the browser.
 */
const LOCALES: Record<string, string> = { en: 'en-LK', si: 'si-LK', ta: 'ta-LK' };

export function formatRupees(amount: string | number | null | undefined, lang = 'en'): string {
  if (amount === null || amount === undefined || amount === '') return '';
  const n = Number(amount);
  if (!Number.isFinite(n)) return '';
  const abs = Math.abs(n);
  const cents = Math.round(abs * 100) % 100 !== 0;
  const text = abs.toLocaleString(LOCALES[lang] ?? 'en-LK', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 });
  // A negative amount (for example a balance below zero) is written "−Rs 7,000", with a real minus sign.
  return `${n < 0 ? '−' : ''}Rs ${text}`;
}
