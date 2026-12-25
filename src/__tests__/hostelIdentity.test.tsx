import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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
    heroHeadline: 'Focused Living. Designed for Scholars.',
    heroHighlight: {
      eyebrow: 'ADMISSIONS OPEN',
      title: '2026 Session',
      subtitle: 'Guided visits available by appointment',
    },
    aboutHeading: 'A Residence Built for Growth',
    aboutImage: 'https://ik.imagekit.io/demo/indeyes-about.jpg',
    aboutVideoUrl: null,
    highlights: [
      { icon: 'shield', title: '24/7 Security', subtitle: 'On-campus warden' },
      { icon: 'book', title: 'Quiet Study Zones', subtitle: 'Dedicated reading hall' },
      { icon: 'users', title: 'Student Community', subtitle: 'Collaborative spaces' },
    ],
    description: 'Clean spacious rooms, nutritious dining, and 24/7 security for college students.',
    amenities: ['WIFI', 'MESS_FOOD', 'CCTV_SECURITY'],
    amenitiesBgImage: 'https://ik.imagekit.io/demo/indeyes-amenities-bg.jpg',
    accommodationCards: [
      {
        title: 'Double Sharing Suite',
        category: 'Rooms',
        description: 'Bright airy rooms with study desks and wardrobes.',
        sharingLabel: '2-Sharing',
        imageUrl: 'https://ik.imagekit.io/demo/indeyes-room.jpg',
      },
      {
        title: 'Central Dining Hall',
        category: 'Dining',
        description: 'Clean hygienic seating serving four meals daily.',
        sharingLabel: '',
        imageUrl: 'https://ik.imagekit.io/demo/indeyes-dining.jpg',
      },
    ],
    galleryImages: [],
    diningInfo: null,
    accommodationInfo: null,
    locationMapImage: null,
    nearbyDestinations: [
      { category: 'college', label: 'City Engineering College', distance: '0.8 km' },
      { category: 'railway', label: 'Main Railway Junction', distance: '3.5 km' },
    ],
    brandTheme: {
      primaryColor: '#143d2b',
      accentColor: '#b89b5e',
      surfaceColor: '#faf8f3',
    },
    address: '12 Lake Road',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    pincode: '462001',
    country: 'India',
    publicPhone: '+91 98765 43210',
    publicEmail: 'hello@indeyes.in',
    googleMapsUrl: 'https://maps.google.com/?q=Indeyes+Hostel',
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

describe('Editorial Multi-Tenant Hostel Identity Landing Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('generates short memorable slugs and blocks reserved system routes', () => {
    expect(suggestShortSlug('Indeyes Boys Hostel')).toBe('indeyes');
    expect(suggestShortSlug('Sunrise Girls Hostel')).toBe('sunrise');
    expect(suggestShortSlug('Green Residency Hostel')).toBe('green');
    expect(suggestShortSlug('City Pride Boys Hostel')).toBe('citypride');

    for (const r of ['login', 'admin', 'student', 'super-admin', 'about', 'hostels']) {
      expect(isReservedSlug(r)).toBe(true);
      expect(isValidSlugCandidate(r)).toBe(false);
    }
    expect(isValidSlugCandidate('indeyes')).toBe(true);
  });

  it('renders all 7 editorial sections, category filtering, no fake enquiry form, no inactive video button, and common /login CTA', async () => {
    vi.mocked(publicIdentityService.getPublicBySlug).mockResolvedValue({
      success: true,
      canonicalSlug: 'indeyes',
      redirectToSlug: null,
      data: makeIdentity(),
    });

    renderSlugRoute('/indeyes');

    // Hero & Navbar
    expect(await screen.findByRole('heading', { name: /Focused Living/i })).toBeInTheDocument();
    expect(screen.getByText('2026 Session')).toBeInTheDocument();
    // No video configured -> must NOT render play/tour buttons
    expect(screen.queryByRole('button', { name: /Watch Tour|Play .* video/i })).not.toBeInTheDocument();

    // About section
    expect(screen.getByRole('heading', { name: 'A Residence Built for Growth' })).toBeInTheDocument();
    expect(screen.getByText('Quiet Study Zones')).toBeInTheDocument();

    // Accommodation cards & category filter
    expect(screen.getByRole('heading', { name: 'Accommodation & Hostel Spaces' })).toBeInTheDocument();
    expect(screen.getByText('Double Sharing Suite')).toBeInTheDocument();
    expect(screen.getByText('Central Dining Hall')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dining' }));
    expect(screen.queryByText('Double Sharing Suite')).not.toBeInTheDocument();
    expect(screen.getByText('Central Dining Hall')).toBeInTheDocument();

    // Amenities (editorial label mapping)
    expect(screen.getByRole('heading', { name: 'Amenities Designed for Better Living' })).toBeInTheDocument();
    expect(screen.getByText('High-Speed Wi-Fi')).toBeInTheDocument();
    expect(screen.getByText('Mess & Dining')).toBeInTheDocument();

    // Location & Nearby
    expect(screen.getByRole('heading', { name: 'Prime Location. Connected Living.' })).toBeInTheDocument();
    expect(screen.getByText('City Engineering College')).toBeInTheDocument();
    expect(screen.getByText('0.8 km')).toBeInTheDocument();

    // Contact (NO fake enquiry form!)
    expect(screen.getByRole('heading', { name: 'Connect with Indeyes Boys Hostel' })).toBeInTheDocument();
    expect(screen.queryByText(/Enquiry Form/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call Hostel/i })).toHaveAttribute('href', 'tel:+919876543210');
    expect(screen.getByRole('link', { name: /Email Hostel/i })).toHaveAttribute('href', 'mailto:hello@indeyes.in');

    // Gallery omitted cleanly when empty
    expect(screen.queryByRole('heading', { name: 'Photo Gallery' })).not.toBeInTheDocument();

    // Powered by Hosteliq + all login links use common /login route
    expect(screen.getAllByText(/Powered by/i).length).toBeGreaterThanOrEqual(1);
    const loginLinks = screen.getAllByRole('link', { name: /Student Login|Login|Portal Access/i });
    loginLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', '/login');
    });
  });

  it('hides optional sections and their nav links when unconfigured', async () => {
    vi.mocked(publicIdentityService.getPublicBySlug).mockResolvedValue({
      success: true,
      canonicalSlug: 'minimal',
      redirectToSlug: null,
      data: makeIdentity({
        name: 'Minimal Hostel',
        slug: 'minimal',
        coverImage: null,
        aboutImage: null,
        heroHighlight: null,
        highlights: [],
        accommodationCards: [],
        galleryImages: [],
        amenities: [],
        nearbyDestinations: [],
        address: null,
        city: null,
        state: null,
        pincode: null,
        googleMapsUrl: null,
      }),
    });

    renderSlugRoute('/minimal');
    expect(await screen.findByRole('heading', { name: /Minimal Hostel/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Accommodation & Hostel Spaces' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Amenities Designed for Better Living' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Prime Location. Connected Living.' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Accommodation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Facilities' })).not.toBeInTheDocument();
  });

  it('isolates 3 distinct hostels (/indeyes, /sunrise, /green) including custom brand themes', async () => {
    vi.mocked(publicIdentityService.getPublicBySlug).mockResolvedValueOnce({
      success: true,
      canonicalSlug: 'sunrise',
      data: makeIdentity({
        name: 'Sunrise Girls Hostel',
        slug: 'sunrise',
        heroHeadline: 'Warm Campus Living',
        publicPhone: '+91 90000 11111',
        brandTheme: { primaryColor: '#1b3a5c', accentColor: '#c9a24b', surfaceColor: '#faf8f5' },
        genderType: 'GIRLS',
      }),
    });
    const first = renderSlugRoute('/sunrise');
    expect(await screen.findByRole('heading', { name: /Warm Campus Living/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call Hostel/i })).toHaveAttribute('href', 'tel:+919000011111');
    first.unmount();

    vi.mocked(publicIdentityService.getPublicBySlug).mockResolvedValueOnce({
      success: true,
      canonicalSlug: 'green',
      data: makeIdentity({
        name: 'Green Residency',
        slug: 'green',
        heroHeadline: 'Serene Student Sanctuary',
        publicPhone: '+91 90000 22222',
        brandTheme: { primaryColor: '#143d2b', accentColor: '#b89b5e', surfaceColor: '#faf8f3' },
        genderType: 'COED',
      }),
    });
    renderSlugRoute('/green');
    expect(await screen.findByRole('heading', { name: /Serene Student Sanctuary/i })).toBeInTheDocument();
    expect(screen.queryByText('Sunrise Girls Hostel')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call Hostel/i })).toHaveAttribute('href', 'tel:+919000022222');
  });

  it('shows valid video tour CTA only when a valid YouTube/Vimeo/MP4 URL is configured', async () => {
    vi.mocked(publicIdentityService.getPublicBySlug).mockResolvedValue({
      success: true,
      canonicalSlug: 'indeyes',
      data: makeIdentity({ aboutVideoUrl: 'https://youtu.be/dQw4w9WgXcQ' }),
    });
    renderSlugRoute('/indeyes');
    expect(await screen.findByRole('button', { name: /Watch Tour/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Play Indeyes Boys Hostel tour video/i })).toBeInTheDocument();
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
    expect(await screen.findByRole('heading', { name: /Focused Living/i })).toBeInTheDocument();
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
