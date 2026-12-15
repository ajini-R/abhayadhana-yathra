/** Describes each kind of content for the generic list and editor screens. */
export interface TrDef { key: string; label: string; max: number; rows?: number; required?: boolean; help?: string }
export interface PlainDef {
  // 'number': a whole number (min/max). 'project': choose one of the projects (or none).
  key: string; label: string; type: 'text' | 'select' | 'date' | 'checkbox' | 'number' | 'project'; required?: boolean; help?: string; max?: number; min?: number;
  options?: { value: string; label: string }[]; default?: string | boolean | null;
}
export interface ContentKind {
  api: string; route: string; publicPath: string; singular: string; plural: string; intro: string;
  titleKey: string; titleIsTranslated: boolean; subtitleKey?: string;
  tr: TrDef[]; plain: PlainDef[]; filterKey?: string; emptyText: string;
}

export const KINDS: Record<string, ContentKind> = {
  projects: {
    api: 'projects', route: 'projects', publicPath: '/projects', singular: 'project', plural: 'Projects',
    intro: 'The things Abaya Dhana Yathra has done and is doing. These appear on the Our work page.',
    titleKey: 'title', titleIsTranslated: true,
    tr: [
      { key: 'title', label: 'Title', max: 200, required: true },
      { key: 'summary', label: 'Short summary', max: 500, rows: 3, help: 'One or two sentences. Shown on the cards.' },
      { key: 'body', label: 'Full story', max: 20000, rows: 14, help: 'You can use **bold**, lists with "-" and ## for headings.' },
    ],
    plain: [
      { key: 'category', label: 'Which group does it belong to?', type: 'select', default: 'project', options: [
        { value: 'project', label: 'Project' }, { value: 'baw_baw_yathra', label: 'Baw Baw Yathra' }, { value: 'shelter', label: 'Shelter' }, { value: 'other', label: 'Other' }] },
      { key: 'isFeatured', label: 'Show this first on the home page', type: 'checkbox', default: false },
      { key: 'progressStatus', label: 'Where is it now?', type: 'select', default: 'ongoing', help: 'Volunteers can ask to join planned and happening projects.', options: [
        { value: 'planned', label: 'Planned' }, { value: 'ongoing', label: 'Happening now' }, { value: 'completed', label: 'Done' }] },
      { key: 'progressPercent', label: 'How far along? (0 to 100, optional)', type: 'number', min: 0, max: 100, default: null, help: 'Shown as a progress bar. Leave empty to hide it.' },
      { key: 'startDate', label: 'Start date (optional)', type: 'date', default: null },
      { key: 'endDate', label: 'End date (optional)', type: 'date', default: null },
      { key: 'volunteersNeeded', label: 'Volunteers needed (optional)', type: 'number', min: 0, max: 1000, default: null, help: 'Shown as "Volunteers: 3 of 10".' },
    ],
    filterKey: 'category', emptyText: 'No projects yet. Add the first one.',
  },
  plans: {
    api: 'plans', route: 'plans', publicPath: '/plans', singular: 'plan', plural: 'Future plans',
    intro: 'Journeys you want to make next. They appear on the road line on the home page and the What\'s next page.',
    titleKey: 'title', titleIsTranslated: true,
    tr: [
      { key: 'title', label: 'Title', max: 200, required: true },
      { key: 'description', label: 'What is the plan?', max: 20000, rows: 10, help: 'What you want to do and what help you need.' },
    ],
    plain: [
      { key: 'planStatus', label: 'Where is it now?', type: 'select', default: 'planned', options: [
        { value: 'planned', label: 'Planned' }, { value: 'ongoing', label: 'Happening now' }, { value: 'completed', label: 'Done' }] },
      { key: 'targetDate', label: 'Aiming for (optional)', type: 'date', default: null, help: 'The day you hope to do it.' },
    ],
    emptyText: 'No plans yet. Add the first journey.',
  },
  articles: {
    api: 'articles', route: 'news', publicPath: '/news', singular: 'news post', plural: 'News',
    intro: 'Updates for supporters. The newest appear on the home page.',
    titleKey: 'title', titleIsTranslated: true,
    tr: [
      { key: 'title', label: 'Headline', max: 200, required: true },
      { key: 'excerpt', label: 'Short summary', max: 500, rows: 3 },
      { key: 'body', label: 'Write your update', max: 30000, rows: 14, help: 'You can use **bold**, lists with "-" and ## for headings.' },
    ],
    plain: [
      { key: 'projectId', label: 'Is this an update about a project? (optional)', type: 'project', default: null, help: 'It will also appear on that project\'s page under "Updates".' },
    ],
    emptyText: 'No news yet. Write the first update.',
  },
  animals: {
    api: 'animals', route: 'animals', publicPath: '/shelter', singular: 'animal', plural: 'Animals',
    intro: 'The animals in your care. They appear on the Shelter page.',
    titleKey: 'name', titleIsTranslated: false, subtitleKey: 'species',
    tr: [{ key: 'story', label: 'Their story', max: 10000, rows: 8 }],
    plain: [
      { key: 'name', label: 'Name', type: 'text', required: true, max: 100 },
      { key: 'species', label: 'What kind of animal?', type: 'text', required: true, max: 100, help: 'For example: Dog, Cat, Monkey.' },
      { key: 'careStatus', label: 'Where are they now?', type: 'select', default: 'in_care', options: [
        { value: 'in_care', label: 'In our care' }, { value: 'adopted', label: 'Adopted' }, { value: 'released', label: 'Back in the wild' }] },
    ],
    emptyText: 'No animals yet. Add the first one.',
  },
};
