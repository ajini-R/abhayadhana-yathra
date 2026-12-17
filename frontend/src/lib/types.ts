// Shapes of what the backend sends. They match backend/src/modules/*.
export type Lang = 'si' | 'en' | 'ta';

export interface Media {
  id: number;
  kind: 'image' | 'video_embed';
  alt: string;
  caption: string;
  width?: number;
  height?: number;
  urls?: { thumb: string; medium: string; large: string };
  provider?: string;
  embedUrl?: string;
  watchUrl?: string;
}

export interface Project {
  id: number; slug: string; publishedAt: string | null;
  title: string; summary: string; body: string;
  category: 'project' | 'baw_baw_yathra' | 'shelter' | 'other';
  isFeatured: boolean; sortOrder: number;
  progressStatus: 'planned' | 'ongoing' | 'completed';
  startDate: string | null; endDate: string | null;
  progressPercent: number | null; volunteersNeeded: number | null;
  cover: Media | null; gallery?: Media[];
}
export type ProjectRole = 'member' | 'coordinator' | 'secretary' | 'treasurer';
export interface ProjectTeam {
  members: { id: number; name: string; role: ProjectRole; photoUrl: string }[];
  othersCount: number; joinedCount: number; volunteersNeeded: number | null;
}
export interface ProjectUpdate { id: number; slug: string; title: string; excerpt: string; publishedAt: string; cover: Media | null }
export interface Plan {
  id: number; slug: string; title: string; description: string;
  planStatus: 'planned' | 'ongoing' | 'completed';
  targetDate: string | null; cover: Media | null; gallery?: Media[];
}
export interface Article {
  id: number; slug: string; publishedAt: string | null;
  title: string; excerpt: string; body: string; projectId: number | null; cover: Media | null; gallery?: Media[];
}
export interface Animal {
  id: number; slug: string; name: string; species: string; story: string;
  careStatus: 'in_care' | 'adopted' | 'released'; cover: Media | null; gallery?: Media[];
}
export interface ImpactStat { id: number; label: string; value: number; suffix: string | null }
export type FeedbackAuthor = 'visitor' | 'beneficiary' | 'volunteer' | 'donor';
export interface Testimonial {
  id: number; displayName: string; displayRelationship: string | null;
  message: string; language: Lang; publishedAt: string;
  authorType: FeedbackAuthor; projectSlug: string | null; projectTitle: string | null;
}
export interface SiteSettings {
  site: { name: string; tagline: string; about: string };
  contact: { whatsapp?: string; email?: string; telegram?: string; phone?: string };
  contactPerson?: string | null; // Step 11: for example "Asanka"
  social?: Partial<Record<SocialKey, string>>; // "Follow us" links; only the ones the admin set
}
export type SocialKey = 'facebookPage' | 'facebookGroup' | 'youtube' | 'founderFacebook' | 'tiktok' | 'instagram';
export interface Paged<T> { data: T[]; meta: { page: number; limit: number; total: number; totalPages: number } }

/** A supporter on the public Donors page. Everything here is shown only with their consent. */
export interface PublicDonor {
  id: number; name: string; message: string | null; photoUrl: string | null;
  totalGiven: string | null; // null when they prefer not to show the amount
  projects: { slug: string; title: string }[];
}
