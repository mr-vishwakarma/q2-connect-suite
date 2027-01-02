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

export interface HostelHeroHighlight {
  eyebrow: string;
  title: string;
  subtitle: string;
}

export interface HostelHighlightItem {
  icon: string;
  title: string;
  subtitle: string;
}

export interface HostelAccommodationCard {
  title: string;
  category: string;
  description: string;
  sharingLabel: string;
  imageUrl: string | null;
  imageFileId?: string;
}

export interface HostelNearbyDestination {
  category: string;
  label: string;
  distance: string;
}

export interface HostelBrandTheme {
  primaryColor: string;
  accentColor: string;
  surfaceColor: string;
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
  heroHeadline?: string | null;
  heroHighlight?: HostelHeroHighlight | null;
  aboutHeading?: string | null;
  aboutImage?: string | null;
  aboutVideoUrl?: string | null;
  highlights?: HostelHighlightItem[];
  description: string | null;
  amenities: string[];
  amenitiesBgImage?: string | null;
  accommodationCards?: HostelAccommodationCard[];
  galleryImages: PublicGalleryImage[];
  diningInfo: string | null;
  accommodationInfo: string | null;
  locationMapImage?: string | null;
  nearbyDestinations?: HostelNearbyDestination[];
  brandTheme?: HostelBrandTheme;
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
  hasPendingChanges?: boolean;
  pendingChangesSubmittedAt?: string | null;
  publicProfileUpdatedAt: string | null;
  publicProfilePublishedAt: string | null;
  publicProfileVersion?: number;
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
    heroHeadline?: string;
    heroHighlight?: HostelHeroHighlight | null;
    aboutHeading?: string;
    aboutImage?: string;
    aboutImageFileId?: string;
    aboutVideoUrl?: string;
    highlights?: HostelHighlightItem[];
    description: string;
    amenities: string[];
    amenitiesBgImage?: string;
    amenitiesBgImageFileId?: string;
    accommodationCards?: HostelAccommodationCard[];
    galleryImages: PublicGalleryImage[];
    diningInfo: string;
    accommodationInfo: string;
    locationMapImage?: string;
    locationMapImageFileId?: string;
    nearbyDestinations?: HostelNearbyDestination[];
    brandTheme?: HostelBrandTheme;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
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

export type HostelProfileSection = 'identity' | 'spaces' | 'facilities' | 'location' | 'theme';

export interface OwnerProfileUpdatePayload {
  expectedVersion?: number;
  section?: HostelProfileSection;
  logo?: string;
  logoFileId?: string;
  coverImage?: string;
  coverImageFileId?: string;
  tagline?: string;
  heroHeadline?: string;
  heroHighlight?: HostelHeroHighlight | null;
  aboutHeading?: string;
  aboutImage?: string;
  aboutImageFileId?: string;
  aboutVideoUrl?: string;
  highlights?: HostelHighlightItem[];
  description?: string;
  amenities?: string[];
  amenitiesBgImage?: string;
  amenitiesBgImageFileId?: string;
  accommodationCards?: HostelAccommodationCard[];
  galleryImages?: PublicGalleryImage[];
  diningInfo?: string;
  accommodationInfo?: string;
  locationMapImage?: string;
  locationMapImageFileId?: string;
  nearbyDestinations?: HostelNearbyDestination[];
  brandTheme?: HostelBrandTheme;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  publicPhone?: string;
  publicEmail?: string;
  googleMapsUrl?: string;
  website?: string;
}

export const publicIdentityService = {
  async getPublicBySlug(slug: string): Promise<PublicIdentityLookupResponse> {
    const res = await api.get(`/public/identity/${encodeURIComponent(slug)}`);
    return res.data;
  },

  async checkSlugAvailability(params: {
    slug?: string;
    name?: string;
    city?: string;
    excludeOrgId?: string;
  }): Promise<SlugCheckResult> {
    const res = await api.get('/super-admin/slug-check', { params });
    return res.data.data;
  },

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

  async approvePendingChanges(
    orgId: string
  ): Promise<{ message: string; data: CombinedHostelIdentityPayload }> {
    const res = await api.post(`/super-admin/organizations/${orgId}/public-identity/approve`);
    return { message: res.data.message, data: res.data.data };
  },

  async discardPendingChanges(
    orgId: string
  ): Promise<{ message: string; data: CombinedHostelIdentityPayload }> {
    const res = await api.post(`/super-admin/organizations/${orgId}/public-identity/discard`);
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
