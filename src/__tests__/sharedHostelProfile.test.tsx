import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HostelPublicProfile from '@/pages/admin/HostelPublicProfile';
import type { CombinedHostelIdentityPayload } from '@/services/api/publicIdentity.service';

const mockGetOwnerProfile = vi.fn();
const mockUpdateOwnerProfile = vi.fn();
const mockRefetchBranches = vi.fn();
const mockApiPost = vi.fn();

let mockAuthState: {
  user: { id: string; role: string; email: string; organizationId: string } | null;
  isAdmin: boolean;
  isWarden: boolean;
  isSuperAdmin: boolean;
} = {
  user: { id: 'w1', role: 'warden', email: 'warden@hostel.test', organizationId: 'org1' },
  isAdmin: false,
  isWarden: true,
  isSuperAdmin: false,
};

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@/contexts/HostelContext', () => ({
  useHostel: () => ({
    refetchBranches: mockRefetchBranches,
  }),
}));

vi.mock('@/services/api/publicIdentity.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api/publicIdentity.service')>();
  return {
    ...actual,
    publicIdentityService: {
      ...actual.publicIdentityService,
      getOwnerProfile: (...args: unknown[]) => mockGetOwnerProfile(...args),
      updateOwnerProfile: (...args: unknown[]) => mockUpdateOwnerProfile(...args),
    },
  };
});

vi.mock('@/lib/api', () => ({
  api: {
    post: (...args: unknown[]) => mockApiPost(...args),
  },
}));

vi.mock('react-toastify', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

function buildPayload(overrides: Partial<CombinedHostelIdentityPayload> = {}): CombinedHostelIdentityPayload {
  return {
    organizationId: 'org1',
    name: 'Emerald Residency',
    slug: 'emerald',
    slugAliases: [],
    canonicalUrl: 'https://hosteliq.in/emerald',
    organizationStatus: 'ACTIVE',
    publicProfileStatus: 'IN_PROGRESS',
    hasPendingChanges: false,
    pendingChangesSubmittedAt: null,
    publicProfileUpdatedAt: '2026-12-20T10:00:00.000Z',
    publicProfilePublishedAt: null,
    publicProfileVersion: 4,
    completion: {
      percentage: 80,
      completedCount: 4,
      totalRequired: 5,
      isReady: false,
      requiredChecks: [
        { key: 'name', label: 'Official hostel name', section: 'onboarding', completed: true },
        { key: 'slug', label: 'Approved public slug', section: 'onboarding', completed: true },
        { key: 'location', label: 'Public address, city & state', section: 'onboarding', completed: true },
        { key: 'description', label: 'Public description (min 20 chars)', section: 'identity', completed: true },
        { key: 'publicContact', label: 'At least one public contact (phone or email)', section: 'contact', completed: false },
      ],
      missingRequired: [{ key: 'publicContact', label: 'At least one public contact (phone or email)', section: 'contact' }],
      optionalChecks: [],
      derivedStatus: 'IN_PROGRESS',
    },
    onboardingSnapshot: {
      name: 'Emerald Residency',
      slug: 'emerald',
      address: '42 Lake View',
      city: 'Indore',
      state: 'Madhya Pradesh',
      pincode: '452001',
      country: 'India',
      contactEmail: '',
      phone: '',
      branchCount: 1,
      primaryBranchName: 'Main Block',
      genderType: 'COED',
      capacity: 80,
      totalRooms: 24,
    },
    editableFields: {
      logo: 'https://ik.imagekit.io/demo/logo.png',
      logoFileId: 'logo-1',
      coverImage: '',
      coverImageFileId: '',
      tagline: 'Safe campus living',
      heroHeadline: '',
      heroHighlight: null,
      aboutHeading: '',
      aboutImage: '',
      aboutImageFileId: '',
      aboutVideoUrl: '',
      highlights: [],
      description: 'Clean student rooms with nutritious dining and high-speed Wi-Fi.',
      amenities: ['WIFI'],
      amenitiesBgImage: '',
      amenitiesBgImageFileId: '',
      accommodationCards: [],
      galleryImages: [],
      diningInfo: '',
      accommodationInfo: '',
      locationMapImage: '',
      locationMapImageFileId: '',
      nearbyDestinations: [],
      brandTheme: { primaryColor: '#143d2b', accentColor: '#b89b5e', surfaceColor: '#faf8f3' },
      publicPhone: '',
      publicEmail: '',
      googleMapsUrl: '',
      website: '',
    },
    publicPreview: {
      name: 'Emerald Residency',
      slug: 'emerald',
      canonicalUrl: 'https://hosteliq.in/emerald',
      logo: 'https://ik.imagekit.io/demo/logo.png',
      coverImage: null,
      tagline: 'Safe campus living',
      description: 'Clean student rooms with nutritious dining and high-speed Wi-Fi.',
      amenities: ['WIFI'],
      galleryImages: [],
      diningInfo: null,
      accommodationInfo: null,
      address: '42 Lake View',
      city: 'Indore',
      state: 'Madhya Pradesh',
      pincode: '452001',
      country: 'India',
      publicPhone: null,
      publicEmail: null,
      googleMapsUrl: null,
      website: null,
      genderType: 'COED',
      capacity: 80,
      totalRooms: 24,
      hasMess: true,
      curfewTime: '22:00',
      branches: [],
      publicProfileStatus: 'IN_PROGRESS',
      updatedAt: '2026-12-20T10:00:00.000Z',
      publishedAt: null,
    },
    ...overrides,
  };
}

describe('Shared Hostel Public Profile (Admin + Warden)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      user: { id: 'w1', role: 'warden', email: 'warden@hostel.test', organizationId: 'org1' },
      isAdmin: false,
      isWarden: true,
      isSuperAdmin: false,
    };
  });

  it('allows Warden to view profile with Admin-only logo lock, keeps completion unchanged until saved, and sends only modified fields + expectedVersion', async () => {
    const initial = buildPayload();
    const updated = buildPayload({
      publicProfileVersion: 5,
      editableFields: { ...initial.editableFields, tagline: 'Updated by Warden' },
    });
    mockGetOwnerProfile.mockResolvedValueOnce(initial);
    mockUpdateOwnerProfile.mockResolvedValueOnce({ message: 'Hostel profile progress saved.', data: updated });

    render(
      <MemoryRouter>
        <HostelPublicProfile />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Hostel Public Page')).toBeInTheDocument());
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('Admin only')).toBeInTheDocument();
    expect(screen.getByText('Official hostel logo is managed by Hostel Admin.')).toBeInTheDocument();

    // Unsaved edit marks dirty and does NOT inflate server completion percentage
    const taglineInput = screen.getByLabelText(/Hostel Tagline/i);
    fireEvent.change(taglineInput, { target: { value: 'Updated by Warden' } });
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();

    // Save sends only changed fields + expectedVersion
    fireEvent.click(screen.getAllByRole('button', { name: /Save Changes/i })[0]);
    await waitFor(() => expect(mockUpdateOwnerProfile).toHaveBeenCalledTimes(1));
    expect(mockUpdateOwnerProfile).toHaveBeenCalledWith({
      tagline: 'Updated by Warden',
      expectedVersion: 4,
    });
    expect(mockRefetchBranches).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
  });

  it('allows Hostel Admin to manage the hostel logo and shows conflict warning on 409 PROFILE_CONFLICT', async () => {
    mockAuthState = {
      user: { id: 'a1', role: 'admin', email: 'admin@hostel.test', organizationId: 'org1' },
      isAdmin: true,
      isWarden: false,
      isSuperAdmin: false,
    };
    const initial = buildPayload();
    mockGetOwnerProfile.mockResolvedValueOnce(initial);
    mockUpdateOwnerProfile.mockRejectedValueOnce({
      response: {
        status: 409,
        data: {
          code: 'PROFILE_CONFLICT',
          message: 'This hostel profile was updated by another user. Reload the latest version and try again.',
        },
      },
    });

    render(
      <MemoryRouter>
        <HostelPublicProfile />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Hostel Public Page')).toBeInTheDocument());
    expect(screen.queryByText('Admin only')).not.toBeInTheDocument();

    // Clicking incomplete publicContact check navigates to Location & Contact tab
    fireEvent.click(screen.getByRole('button', { name: /At least one public contact/i }));
    const phoneInput = await screen.findByLabelText(/Public Reception Phone/i);
    fireEvent.change(phoneInput, { target: { value: '+91 98765 11223' } });

    fireEvent.click(screen.getAllByRole('button', { name: /Save Changes/i })[0]);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/updated by another user/i);
    expect(screen.getByRole('button', { name: /Reload Latest/i })).toBeInTheDocument();
  });

  it('shows error state with Retry button instead of infinite spinner when profile fetch fails', async () => {
    mockGetOwnerProfile
      .mockRejectedValueOnce({ response: { data: { message: 'Temporary server outage' } } })
      .mockResolvedValueOnce(buildPayload());

    render(
      <MemoryRouter>
        <HostelPublicProfile />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Unable to load hostel profile')).toBeInTheDocument());
    expect(screen.getByText('Temporary server outage')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await waitFor(() => expect(screen.getByText('Hostel Public Page')).toBeInTheDocument());
  });

  it('uploadService does not fall back to /upload/file when /upload/authorize returns 403', async () => {
    const { uploadMedia } = await import('@/utils/uploadService');
    mockApiPost.mockRejectedValueOnce({
      response: { status: 403, data: { message: "Role 'warden' is not authorized to upload category FEE_RECEIPT" } },
    });

    const file = new File(['png'], 'receipt.png', { type: 'image/png' });
    await expect(uploadMedia(file, { category: 'FEE_RECEIPT', resourceId: 'org1' })).rejects.toThrow(
      /not authorized to upload category FEE_RECEIPT/i
    );
    expect(mockApiPost).toHaveBeenCalledTimes(1);
    expect(mockApiPost).toHaveBeenCalledWith('/upload/authorize', expect.any(Object));
  });
});
