import { z } from 'zod';

export const LANGS = ['si', 'en', 'ta'] as const;
export type Lang = (typeof LANGS)[number];
export type Translated = Partial<Record<Lang, string>>;

export const langSchema = z.enum(LANGS);

/** Choose the visitor's language, falling back to English, then to any available text. */
export function pick(value: unknown, lang: Lang): string {
  if (!value || typeof value !== 'object') return '';
  const v = value as Translated;
  return (v[lang] && v[lang]!.trim()) || (v.en && v.en.trim()) || Object.values(v).find((x) => x && x.trim()) || '';
}

/** A translated text where English is required (titles). */
export const requiredText = (max: number) =>
  z.object({
    en: z.string().trim().min(1, 'English text is required').max(max),
    si: z.string().trim().max(max).optional(),
    ta: z.string().trim().max(max).optional(),
  });

/** A translated text where every language is optional (summaries, bodies). */
export const optionalText = (max: number) =>
  z.object({
    en: z.string().trim().max(max).optional(),
    si: z.string().trim().max(max).optional(),
    ta: z.string().trim().max(max).optional(),
  });

/** Remove empty languages before saving, so the database only holds real text. */
export function cleanTranslated(value: Translated | undefined): Translated {
  const out: Translated = {};
  if (!value) return out;
  for (const lang of LANGS) {
    const text = value[lang]?.trim();
    if (text) out[lang] = text;
  }
  return out;
}
