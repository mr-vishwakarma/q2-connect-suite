import { api } from '@/lib/api';

export type PublicProfileStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'READY_FOR_REVIEW'
  | 'PUBLISHED'
  | 'UNPUBLISHED';

export type SlugAvailabilityStatus = 'AVAILABLE' | 'TAKEN' | 'RESERVED' | 'INVALID';

export interface PublicGalleryImage {
  url: string;
  fileId?: string;
  caption?: string;
}

export interface PublicBranchSummary {
  id: string;
  name: string;
  city: string;
  state: string;
  address: string;
  genderType: 'GIRLS' | 'BOYS' | 'COED';
  capacity: number;
  totalRooms: number;
}

export interface PublicHostelIdentity {
  name: string;
  slug: string;
  canonicalUrl: string;
  logo: string | null;
  coverImage: string | null;
  tagline: string | null;
  description: string | null;
  amenities: string[];
  galleryImages: PublicGalleryImage[];
  diningInfo: string | null;
  accommodationInfo: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  country: string;
  publicPhone: string | null;
  publicEmail: string | null;
  googleMapsUrl: string | null;
  website: string | null;
  genderType: 'GIRLS' | 'BOYS' | 'COED' | null;
  capacity: number | null;
  totalRooms: number | null;
  hasMess: boolean | null;
  curfewTime: string | null;
  branches: PublicBranchSummary[];
  publicProfileStatus: PublicProfileStatus;
  updatedAt: string | null;
  publishedAt: string | null;
}

export interface ProfileCompletionCheck {
  key: string;
  label: string;
  section?: string;
  completed: boolean;
}

export interface ProfileCompletionSummary {
  percentage: number;
  completedCount: number;
  totalRequired: number;
  isReady: boolean;
  requiredChecks: ProfileCompletionCheck[];
  missingRequired: Array<{ key: string; label: string; section: string }>;
  optionalChecks: ProfileCompletionCheck[];
  derivedStatus: PublicProfileStatus;
}

export interface CombinedHostelIdentityPayload {
  organizationId: string;
  name: string;
  slug: string;
  slugAliases: string[];
  canonicalUrl: string;
  organizationStatus: string;
  publicProfileStatus: PublicProfileStatus;
  publicProfileUpdatedAt: string | null;
  publicProfilePublishedAt: string | null;
  completion: ProfileCompletionSummary;
  onboardingSnapshot: {
    name: string;
    slug: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    country: string;
    contactEmail: string;
    phone: string;
    branchCount: number;
    primaryBranchName: string;
    genderType: 'GIRLS' | 'BOYS' | 'COED' | null;
    capacity: number;
    totalRooms: number;
  };
  editableFields: {
    logo: string;
    logoFileId: string;
    coverImage: string;
    coverImageFileId: string;
    tagline: string;
    description: string;
    amenities: string[];
    galleryImages: PublicGalleryImage[];
    diningInfo: string;
    accommodationInfo: string;
    publicPhone: string;
    publicEmail: string;
    googleMapsUrl: string;
    website: string;
  };
  publicPreview: PublicHostelIdentity;
}

export interface SlugCheckResult {
  slug: string;
  canonicalUrl: string;
  status: SlugAvailabilityStatus;
  message: string;
  suggestions: string[];
}

export interface PublicIdentityLookupResponse {
  success: boolean;
  canonicalSlug?: string;
  redirectToSlug?: string | null;
  data?: PublicHostelIdentity;
  code?: 'HOSTEL_NOT_FOUND' | 'HOSTEL_UNPUBLISHED' | 'HOSTEL_INCOMPLETE';
  message?: string;
  name?: string;
}

export interface OwnerProfileUpdatePayload {
  logo?: string;
  logoFileId?: string;
  coverImage?: string;
  coverImageFileId?: string;
  tagline?: string;
  description?: string;
  amenities?: string[];
  galleryImages?: PublicGalleryImage[];
  diningInfo?: string;
  accommodationInfo?: string;
  publicPhone?: string;
  publicEmail?: string;
  googleMapsUrl?: string;
  website?: string;
}

export const publicIdentityService = {
  // Public unauthenticated resolution for `hosteliq.in/:hostelSlug`
  async getPublicBySlug(slug: string): Promise<PublicIdentityLookupResponse> {
    const res = await api.get(`/public/identity/${encodeURIComponent(slug)}`);
    return res.data;
  },

  // Super Admin slug availability check
  async checkSlugAvailability(params: {
    slug?: string;
    name?: string;
    city?: string;
    excludeOrgId?: string;
  }): Promise<SlugCheckResult> {
    const res = await api.get('/super-admin/slug-check', { params });
    return res.data.data;
  },

  // Hostel Owner profile completion
  async getOwnerProfile(): Promise<CombinedHostelIdentityPayload> {
    const res = await api.get('/hostels/public-profile');
    return res.data.data;
  },

  async updateOwnerProfile(
    payload: OwnerProfileUpdatePayload
  ): Promise<{ message: string; data: CombinedHostelIdentityPayload }> {
    const res = await api.put('/hostels/public-profile', payload);
    return { message: res.data.message, data: res.data.data };
  },

  async previewOwnerProfile(): Promise<PublicHostelIdentity> {
    const res = await api.get('/hostels/public-profile/preview');
    return res.data.data;
  },

  // Super Admin organization public identity visibility & controls
  async getSuperAdminIdentity(orgId: string): Promise<CombinedHostelIdentityPayload> {
    const res = await api.get(`/super-admin/organizations/${orgId}/public-identity`);
    return res.data.data;
  },

  async previewSuperAdminIdentity(orgId: string): Promise<PublicHostelIdentity> {
    const res = await api.get(`/super-admin/organizations/${orgId}/public-identity/preview`);
    return res.data.data;
  },

  async setSuperAdminPublicationStatus(
    orgId: string,
    status: 'PUBLISHED' | 'UNPUBLISHED'
  ): Promise<{ message: string; data: CombinedHostelIdentityPayload }> {
    const res = await api.patch(`/super-admin/organizations/${orgId}/public-identity`, { status });
    return { message: res.data.message, data: res.data.data };
  },

  async changeOrganizationSlug(
    orgId: string,
    slug: string
  ): Promise<{
    message: string;
    data: { slug: string; previousSlug: string; slugAliases: string[]; canonicalUrl: string };
  }> {
    const res = await api.patch(`/super-admin/organizations/${orgId}/slug`, { slug });
    return { message: res.data.message, data: res.data.data };
  },
};

export const PUBLIC_PROFILE_STATUS_META: Record<
  PublicProfileStatus,
  { label: string; badgeClass: string }
> = {
  NOT_STARTED: {
    label: 'Not Started',
    badgeClass: 'bg-secondary text-muted-foreground border-border',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  READY_FOR_REVIEW: {
    label: 'Ready for Review',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/35',
  },
  PUBLISHED: {
    label: 'Published',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35',
  },
  UNPUBLISHED: {
    label: 'Unpublished',
    badgeClass: 'bg-red-500/15 text-red-400 border-red-500/35',
  },
};
