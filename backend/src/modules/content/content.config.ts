import { z } from 'zod';

/**
 * Projects, plans, articles and animals all work the same way:
 * translated text, draft/published/archived, a cover photo and a gallery.
 * Instead of copying code four times, each one is described here and shared logic does the rest.
 */
export interface I18nField {
  key: string; // name in the API (camelCase)
  column: string; // name in the database (snake_case)
  required?: boolean;
  max: number;
}

export interface PlainField {
  key: string;
  column: string;
  schema: z.ZodTypeAny;
}

export interface FilterField {
  param: string; // query string name, e.g. ?category=shelter
  column: string;
  values: readonly string[];
}

export interface ContentConfig {
  entityType: 'project' | 'plan' | 'article' | 'animal';
  table: 'projects' | 'future_plans' | 'articles' | 'animals';
  label: string;
  i18n: I18nField[];
  plain: PlainField[];
  filters: FilterField[];
  searchColumns: string[]; // columns searched by ?q=
  slugFrom: (body: Record<string, unknown>) => string;
  publicOrder: string; // fixed text written here, never taken from a visitor
}

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .nullable();

const sortOrder = z.number().int().min(-10000).max(10000);

export const CATEGORIES = ['project', 'baw_baw_yathra', 'shelter', 'other'] as const;
export const PLAN_STATUSES = ['planned', 'ongoing', 'completed'] as const;
export const CARE_STATUSES = ['in_care', 'adopted', 'released'] as const;

const titleOf = (b: Record<string, unknown>) => String((b.title as { en?: string } | undefined)?.en ?? '');

export const projectsConfig: ContentConfig = {
  entityType: 'project',
  table: 'projects',
  label: 'Project',
  i18n: [
    { key: 'title', column: 'title', required: true, max: 200 },
    { key: 'summary', column: 'summary', max: 500 },
    { key: 'body', column: 'body', max: 20000 },
  ],
  plain: [
    { key: 'category', column: 'category', schema: z.enum(CATEGORIES) },
    { key: 'isFeatured', column: 'is_featured', schema: z.boolean() },
    { key: 'sortOrder', column: 'sort_order', schema: sortOrder },
    // Step 6: where the project is now. (The database also checks that the end is not before the start.)
    { key: 'progressStatus', column: 'progress_status', schema: z.enum(PLAN_STATUSES) },
    { key: 'startDate', column: 'start_date', schema: dateOnly },
    { key: 'endDate', column: 'end_date', schema: dateOnly },
    { key: 'progressPercent', column: 'progress_percent', schema: z.number().int().min(0).max(100).nullable() },
    { key: 'volunteersNeeded', column: 'volunteers_needed', schema: z.number().int().min(0).max(1000).nullable() },
  ],
  filters: [
    { param: 'category', column: 'category', values: CATEGORIES },
    { param: 'progressStatus', column: 'progress_status', values: PLAN_STATUSES },
  ],
  searchColumns: ['title', 'summary'],
  slugFrom: titleOf,
  publicOrder: 'is_featured DESC, sort_order ASC, published_at DESC, id DESC',
};

export const plansConfig: ContentConfig = {
  entityType: 'plan',
  table: 'future_plans',
  label: 'Plan',
  i18n: [
    { key: 'title', column: 'title', required: true, max: 200 },
    { key: 'description', column: 'description', max: 20000 },
  ],
  plain: [
    { key: 'planStatus', column: 'plan_status', schema: z.enum(PLAN_STATUSES) },
    { key: 'targetDate', column: 'target_date', schema: dateOnly },
    { key: 'sortOrder', column: 'sort_order', schema: sortOrder },
  ],
  filters: [{ param: 'planStatus', column: 'plan_status', values: PLAN_STATUSES }],
  searchColumns: ['title', 'description'],
  slugFrom: titleOf,
  publicOrder: 'sort_order ASC, target_date ASC NULLS LAST, id DESC',
};

export const articlesConfig: ContentConfig = {
  entityType: 'article',
  table: 'articles',
  label: 'Article',
  i18n: [
    { key: 'title', column: 'title', required: true, max: 200 },
    { key: 'excerpt', column: 'excerpt', max: 500 },
    { key: 'body', column: 'body', max: 30000 },
  ],
  // Step 6: a news post can be an update about one project (shown on that project's page).
  plain: [{ key: 'projectId', column: 'project_id', schema: z.number().int().positive().nullable() }],
  filters: [],
  searchColumns: ['title', 'excerpt'],
  slugFrom: titleOf,
  publicOrder: 'published_at DESC, id DESC',
};

export const animalsConfig: ContentConfig = {
  entityType: 'animal',
  table: 'animals',
  label: 'Animal',
  i18n: [{ key: 'story', column: 'story', max: 10000 }],
  plain: [
    { key: 'name', column: 'name', schema: z.string().trim().min(1).max(100) },
    { key: 'species', column: 'species', schema: z.string().trim().min(1).max(100) },
    { key: 'careStatus', column: 'care_status', schema: z.enum(CARE_STATUSES) },
  ],
  filters: [{ param: 'careStatus', column: 'care_status', values: CARE_STATUSES }],
  searchColumns: ['name', 'species', 'story'],
  slugFrom: (b) => String(b.name ?? ''),
  publicOrder: 'published_at DESC, id DESC',
};
