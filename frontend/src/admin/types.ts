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
  authorType: 'visitor' | 'beneficiary' | 'volunteer' | 'donor'; projectId: number | null; projectTitle: string | null;
}
export interface ImpactItem { id: number; label: Tr; value: number; suffix: string; sortOrder: number; isVisible: boolean }
export interface AuditItem { id: number; action: string; entityType: string | null; entityId: number | null; createdAt: string; adminName: string | null }
export interface SettingsData {
  contact: { whatsapp: string | null; email: string | null; telegram: string | null; phone: string | null; person: string | null };
  assistant: { enabled: boolean; welcome: Tr; extraFacts: string }; // Step 11
  social: Record<'facebookPage' | 'facebookGroup' | 'youtube' | 'founderFacebook' | 'tiktok' | 'instagram', string | null>;
  site: { name: Tr; tagline: Tr; about: Tr };
}

export type VolunteerPosition = 'member' | 'committee_member' | 'secretary' | 'treasurer' | 'chairman';
export interface VolunteerItem {
  id: number; name: string; email: string; status: 'pending' | 'approved' | 'rejected';
  phone: string; city: string; skills: string; availability: string; motivation: string; language: string;
  position: VolunteerPosition; createdAt: string; lastLoginAt: string | null; reviewedAt: string | null;
  hasPhoto: boolean; photoConsent: boolean;
}

export type ProjectRole = 'member' | 'coordinator' | 'secretary' | 'treasurer';
export interface ProjectMember {
  projectId: number; userId: number; name: string; email: string; phone: string; city: string;
  hasPhoto: boolean; photoConsent: boolean; role: ProjectRole; status: 'requested' | 'approved' | 'rejected';
  message: string; requestedAt: string; decidedAt: string | null; projectTitle?: string;
}

// ---------- Step 8: donors and donations (amounts are text like "5000.00", exact decimals) ----------
export type DonationMethod = 'bank_transfer' | 'cash' | 'online_transfer' | 'other';
export interface DonationItem {
  id: number; amount: string; donatedOn: string; method: DonationMethod; note: string;
  donorId: number | null; donorName: string | null; donorShownAs: string | null;
  projectId: number | null; projectTitle: string | null;
  recordedBy: string | null; createdAt: string; deletedAt: string | null;
}
export interface DonorItem {
  id: number; name: string; publicName: string | null; phone: string | null; email: string | null; city: string | null;
  note: string; publicMessage: string; hasPhoto: boolean;
  isPublic: boolean; showAmount: boolean; showPhoto: boolean; consentAt: string | null; createdAt: string;
  totalGiven: string; donationCount: number; lastDonationOn: string | null;
  donations?: DonationItem[];
}
