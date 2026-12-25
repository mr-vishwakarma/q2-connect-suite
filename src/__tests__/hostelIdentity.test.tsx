import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import HostelIdentityPage from '@/pages/HostelIdentityPage';
import { publicIdentityService, type PublicHostelIdentity } from '@/services/api/publicIdentity.service';
import { isReservedSlug, isValidSlugCandidate, suggestShortSlug } from '@/utils/hostelSlug';

vi.mock('@/services/api/publicIdentity.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api/publicIdentity.service')>();
  return {
    ...actual,
    publicIdentityService: {
      ...actual.publicIdentityService,
      getPublicBySlug: vi.fn(),
      previewOwnerProfile: vi.fn(),
      previewSuperAdminIdentity: vi.fn(),
    },
  };
});

function makeIdentity(overrides: Partial<PublicHostelIdentity> = {}): PublicHostelIdentity {
  return {
    name: 'Indeyes Boys Hostel',
    slug: 'indeyes',
    canonicalUrl: 'https://hosteliq.in/indeyes',
    logo: 'https://ik.imagekit.io/demo/indeyes-logo.png',
    coverImage: 'https://ik.imagekit.io/demo/indeyes-cover.jpg',
    tagline: 'Modern student living near top colleges',
    description: 'Clean spacious rooms, nutritious dining, and 24/7 security.',
    amenities: ['WIFI', 'MESS_FOOD', 'CCTV_SECURITY'],
    galleryImages: [],
    diningInfo: null,
    accommodationInfo: null,
    address: '12 Lake Road',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    pincode: '462001',
    country: 'India',
    publicPhone: '+91 98765 43210',
    publicEmail: 'hello@indeyes.in',
    googleMapsUrl: null,
    website: null,
    genderType: 'BOYS',
    capacity: 120,
    totalRooms: 40,
    hasMess: true,
    curfewTime: '22:00',
    branches: [],
    publicProfileStatus: 'PUBLISHED',
    updatedAt: '2026-12-25T00:00:00.000Z',
    publishedAt: '2026-12-25T00:00:00.000Z',
    ...overrides,
  };
}

function renderSlugRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<div data-testid="common-login">Common Hosteliq Login</div>} />
        <Route path="/:hostelSlug" element={<HostelIdentityPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Dynamic Multi-Tenant Hostel Identity Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('generates short memorable slugs and blocks reserved system routes', () => {
    expect(suggestShortSlug('Indeyes Boys Hostel')).toBe('indeyes');
    expect(suggestShortSlug('Sunrise Girls Hostel')).toBe('sunrise');
    expect(suggestShortSlug('Green Residency Hostel')).toBe('green');
    expect(suggestShortSlug('City Pride Boys Hostel')).toBe('citypride');

    expect(isReservedSlug('login')).toBe(true);
    expect(isReservedSlug('admin')).toBe(true);
    expect(isReservedSlug('student')).toBe(true);
    expect(isReservedSlug('super-admin')).toBe(true);
    expect(isReservedSlug('about')).toBe(true);
    expect(isReservedSlug('hostels')).toBe(true);
    expect(isValidSlugCandidate('login')).toBe(false);
    expect(isValidSlugCandidate('indeyes')).toBe(true);
  });

  it('renders Indeyes identity dynamically with common Login CTA and hides empty optional gallery', async () => {
    vi.mocked(publicIdentityService.getPublicBySlug).mockResolvedValue({
      success: true,
      canonicalSlug: 'indeyes',
      redirectToSlug: null,
      data: makeIdentity(),
    });

    renderSlugRoute('/indeyes');

    expect(await screen.findByRole('heading', { name: 'Indeyes Boys Hostel' })).toBeInTheDocument();
    expect(screen.getByText('Modern student living near top colleges')).toBeInTheDocument();
    expect(screen.getByText('Wifi')).toBeInTheDocument();
    expect(screen.getByText('Mess Food')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Photo Gallery' })).not.toBeInTheDocument();
    expect(screen.getAllByText(/Powered by/i).length).toBeGreaterThanOrEqual(1);

    const loginLinks = screen.getAllByRole('link', { name: /Login/i });
    loginLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', '/login');
    });
  });

  it('isolates different hostel slugs (/sunrise vs /green)', async () => {
    vi.mocked(publicIdentityService.getPublicBySlug).mockResolvedValueOnce({
      success: true,
      canonicalSlug: 'sunrise',
      data: makeIdentity({ name: 'Sunrise Girls Hostel', slug: 'sunrise', genderType: 'GIRLS' }),
    });
    const first = renderSlugRoute('/sunrise');
    expect(await screen.findByRole('heading', { name: 'Sunrise Girls Hostel' })).toBeInTheDocument();
    first.unmount();

    vi.mocked(publicIdentityService.getPublicBySlug).mockResolvedValueOnce({
      success: true,
      canonicalSlug: 'green',
      data: makeIdentity({ name: 'Green Residency', slug: 'green', genderType: 'COED' }),
    });
    renderSlugRoute('/green');
    expect(await screen.findByRole('heading', { name: 'Green Residency' })).toBeInTheDocument();
    expect(screen.queryByText('Sunrise Girls Hostel')).not.toBeInTheDocument();
  });

  it('never fetches API for reserved routes and renders NotFound', () => {
    renderSlugRoute('/admin');
    expect(publicIdentityService.getPublicBySlug).not.toHaveBeenCalled();
    expect(screen.getByText(/Page not found/i)).toBeInTheDocument();
  });

  it('redirects old slug aliases to the new canonical URL', async () => {
    vi.mocked(publicIdentityService.getPublicBySlug)
      .mockResolvedValueOnce({
        success: true,
        canonicalSlug: 'indeyes-hq',
        redirectToSlug: 'indeyes-hq',
        data: makeIdentity({ slug: 'indeyes-hq' }),
      })
      .mockResolvedValueOnce({
        success: true,
        canonicalSlug: 'indeyes-hq',
        redirectToSlug: null,
        data: makeIdentity({ slug: 'indeyes-hq' }),
      });

    renderSlugRoute('/indeyes');
    expect(await screen.findByRole('heading', { name: 'Indeyes Boys Hostel' })).toBeInTheDocument();
  });

  it('shows Not Found on 404 unknown slug and Unavailable on 403 unpublished slug', async () => {
    const err404 = Object.assign(new Error('Not found'), {
      isAxiosError: true,
      response: { status: 404, data: { code: 'HOSTEL_NOT_FOUND' } },
    });
    vi.mocked(publicIdentityService.getPublicBySlug).mockRejectedValueOnce(err404);
    const first = renderSlugRoute('/unknownslug');
    expect(await screen.findByText('Hostel Page Not Found')).toBeInTheDocument();
    first.unmount();

    const err403 = Object.assign(new Error('Unpublished'), {
      isAxiosError: true,
      response: { status: 403, data: { code: 'HOSTEL_UNPUBLISHED', name: 'Draft Hostel' } },
    });
    vi.mocked(publicIdentityService.getPublicBySlug).mockRejectedValueOnce(err403);
    renderSlugRoute('/drafthostel');
    expect(await screen.findByText(/Draft Hostel is Unavailable/i)).toBeInTheDocument();
  });
});
