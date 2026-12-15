import type { Media } from '../lib/types';

export type Tr = { en?: string; si?: string; ta?: string };
export type Status = 'draft' | 'published' | 'archived';
export interface AdminMedia extends Media { altText: Tr; captionText: Tr; inGallery: boolean }
export interface Meta { page: number; limit: number; total: number; totalPages: number; pending?: number }
export interface Admin { id: number; email: string; name: string; role?: 'admin' }

export interface FeedbackItem {
  id: number; type: 'testimonial' | 'suggestion' | 'complaint';
  name: string | null; email: string | null; phone: string | null; message: string; language: string;
  wantsReply: boolean; displayName: string | null; displayRelationship: string | null;
  publicationConsent: boolean; relationshipConsent: boolean;
  status: 'pending' | 'approved' | 'rejected' | 'resolved' | 'archived';
  isPublished: boolean; publishedAt: string | null; adminNote: string | null;
  createdAt: string; moderatedAt: string | null;
}
export interface ImpactItem { id: number; label: Tr; value: number; suffix: string; sortOrder: number; isVisible: boolean }
export interface AuditItem { id: number; action: string; entityType: string | null; entityId: number | null; createdAt: string; adminName: string | null }
export interface SettingsData {
  contact: { whatsapp: string | null; email: string | null; telegram: string | null; phone: string | null };
  site: { name: Tr; tagline: Tr; about: Tr };
}
