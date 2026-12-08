/** "Shelter Project 2026!" -> "shelter-project-2026" (only a-z, 0-9 and dashes). */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
