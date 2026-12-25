import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { StylecraftLandingPage } from '@/components/landing/stylecraft/StylecraftLandingPage';
import {
  ConnectCtaSkeleton,
  DashboardShowcaseSkeleton,
  FeaturePillarsSkeleton,
  LandingFooterSkeleton,
  MobileAppShowcaseSkeleton,
  SecurityObsessedSkeleton,
} from '@/components/landing/stylecraft/LandingSectionSkeletons';
import { SkeletonImage } from '@/components/landing/stylecraft/SkeletonImage';

function renderLandingPage() {
  return render(
    <MemoryRouter>
      <StylecraftLandingPage />
    </MemoryRouter>
  );
}

describe('Hosteliq Landing Page Regression & Redesign Contract', () => {
  it('preserves existing hero headline, navigation links, and Connect CTA', async () => {
    renderLandingPage();

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveAttribute('data-testid', 'hero-typed-tagline');
    expect(h1).toHaveAttribute('data-active-tagline', 'Your Hostel. Under Control.');
    expect(h1.textContent).not.toMatch(/^Hosteliq$/i);
    expect(screen.getByText(/Every Room\. Every Student\. One Platform\./i)).toBeInTheDocument();
    expect(screen.getByText(/Less Paperwork\. Smarter Hostel Management\./i)).toBeInTheDocument();

    const platformLink = screen.getByRole('link', { name: 'Platform' });
    const featuresLink = screen.getByRole('link', { name: 'Features' });
    const aboutLink = screen.getByRole('link', { name: 'About' });

    expect(platformLink).toHaveAttribute('href', '#platform');
    expect(featuresLink).toHaveAttribute('href', '/hostel-management-system');
    expect(aboutLink).toHaveAttribute('href', '/about');
    expect(screen.getAllByRole('button', { name: /Login/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('button', { name: /Connect With Us/i }).length).toBeGreaterThanOrEqual(1);
  });

  it('renders sequential MetaMask-inspired Hosteliq showcase sections without duplicate security sections', async () => {
    renderLandingPage();

    expect(
      await screen.findByRole('heading', { name: /Hostel management is better together/i }, { timeout: 4000 })
    ).toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { name: /Everything your hostel needs/i }, { timeout: 4000 })
    ).toBeInTheDocument();

    const securityHeadings = await screen.findAllByRole(
      'heading',
      { name: /Security obsessed, on your behalf/i },
      { timeout: 4000 }
    );
    expect(securityHeadings).toHaveLength(1);

    expect(
      await screen.findByRole('heading', { name: /Hostel operations at your fingertips/i }, { timeout: 4000 })
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('heading', { name: /Powerful Tools for Everyday Hostel Life/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Simple to Start\. Easier to Manage/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Making Hostel Management Simpler/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Top Verified Hostels Across India on Hosteliq/i })
    ).not.toBeInTheDocument();
  });

  it('provides valid Hosteliq routes on all four colorful feature card CTAs', async () => {
    renderLandingPage();

    const roomsCta = await screen.findByRole('link', { name: /Explore rooms/i }, { timeout: 4000 });
    const studentsCta = await screen.findByRole('link', { name: /Explore students/i }, { timeout: 4000 });
    const paymentsCta = await screen.findByRole('link', { name: /Explore payments/i }, { timeout: 4000 });
    const opsCta = await screen.findByRole('link', { name: /Explore operations/i }, { timeout: 4000 });

    expect(roomsCta).toHaveAttribute('href', '/hostel-management-system#rooms');
    expect(studentsCta).toHaveAttribute('href', '/hostel-management-system#students');
    expect(paymentsCta).toHaveAttribute('href', '/hostel-management-system#payments');
    expect(opsCta).toHaveAttribute('href', '/hostel-management-system#operations');
  });

  it('renders non-empty descriptive alt text on all images and never displays unverified claims', async () => {
    const { container } = renderLandingPage();

    await screen.findByRole('heading', { name: /Hostel operations at your fingertips/i }, { timeout: 4000 });

    await waitFor(() => {
      const imgs = container.querySelectorAll('img');
      expect(imgs.length).toBeGreaterThan(3);
      imgs.forEach((img) => {
        expect(img.getAttribute('alt')?.trim().length).toBeGreaterThan(0);
      });
    });

    const pageText = container.textContent || '';
    expect(pageText).not.toMatch(/4\.8\s*★|4\.7\s*★|App Store|Google Play|250k\+|50Cr\+|500\+\s*hostels/i);
  });

  it('enforces responsive Hero frame, valid navbar icon sizing, reconciled 91.1% occupancy, and MotionConfig reducedMotion', async () => {
    const { container } = renderLandingPage();

    await screen.findByRole('heading', { name: /Hostel operations at your fingertips/i }, { timeout: 4000 });

    // Hero frame uses min-h-[100svh] (no rigid h-[100dvh] clipping on short viewports)
    expect(container.querySelector('.min-h-\\[100svh\\]')).toBeInTheDocument();

    // Navbar login icon uses valid sm:w-4 sm:h-4 (never invalid sm:w-4.5 sm:h-4.5)
    const loginPortalBtn = screen.getByRole('button', { name: /Login to Portal/i });
    const loginIcon = loginPortalBtn.querySelector('svg');
    expect(loginIcon).toBeInTheDocument();
    expect(loginIcon?.getAttribute('class')).toContain('sm:w-4');
    expect(loginIcon?.getAttribute('class')).toContain('sm:h-4');
    expect(container.innerHTML).not.toContain('sm:w-4.5');

    // Reconciled occupancy metric (226 / 248 = 91.1%) across Dashboard & Mobile showcases
    const pageText = container.textContent || '';
    expect(pageText).toContain('91.1%');
    expect(pageText).not.toContain('91.8%');

    // Accessible quick-action tablist/tabpanel wiring on Mobile showcase
    const mobileTabPanel = document.getElementById('mobile-quick-action-panel');
    expect(mobileTabPanel).toHaveAttribute('role', 'tabpanel');
    const allotmentTab = document.getElementById('mobile-qa-tab-allotment');
    expect(allotmentTab).toHaveAttribute('aria-controls', 'mobile-quick-action-panel');

    // Transparent PNG corner emblems (no mix-blend-multiply white box artifacts) + spatial 3D motion control
    const dashboardSrc = readFileSync(
      resolve(process.cwd(), 'src/components/landing/stylecraft/DashboardShowcaseSection.tsx'),
      'utf8'
    );
    expect(dashboardSrc).toContain('emblem-hostel-cube.png');
    expect(dashboardSrc).not.toContain('emblem-hostel-cube.jpg');
    expect(dashboardSrc).not.toContain('mix-blend-multiply');
    expect(dashboardSrc).toContain('ParallaxScene');
    expect(dashboardSrc).toContain('BackElementsLayer');
    expect(screen.queryByTestId('parallax-motion-toggle')).not.toBeInTheDocument();

    // Root landing wrapper uses <MotionConfig reducedMotion="user"> and extracted warm peach-ivory canvas
    const landingSource = readFileSync(
      resolve(process.cwd(), 'src/components/landing/stylecraft/StylecraftLandingPage.tsx'),
      'utf8'
    );
    expect(landingSource).toContain('<MotionConfig reducedMotion="user">');
    expect(landingSource).toContain('landing-warm-canvas');
  });

  it('wires 3D corner-tilt cards on all four feature pillars and left/center/right reveals on security cards', async () => {
    const { container } = renderLandingPage();

    await screen.findByRole('heading', { name: /Security obsessed, on your behalf/i }, { timeout: 4000 });

    // All 4 feature pillar cards wrapped in TiltCard3D
    for (const id of ['rooms-beds', 'student-roster', 'fees-payments', 'daily-operations']) {
      expect(container.querySelector(`[data-tilt-card="${id}"]`)).toBeInTheDocument();
    }

    // Security directional reveals: left / center / right + 3D tilt wrappers
    const accessEl = container.querySelector('[data-reveal-direction="left"]');
    const kycEl = container.querySelector('[data-reveal-direction="center"]');
    const wardenEl = container.querySelector('[data-reveal-direction="right"]');
    expect(accessEl).toBeInTheDocument();
    expect(kycEl).toBeInTheDocument();
    expect(wardenEl).toBeInTheDocument();
    expect(accessEl?.textContent).toMatch(/Secure Access Control/i);
    expect(kycEl?.textContent).toMatch(/Verified Student KYC/i);
    expect(wardenEl?.textContent).toMatch(/Warden & Support/i);
  });

  it('renders the 5-layer spatial 3D parallax Hero scene without colliding with Dashboard Showcase controls', () => {
    const { container, unmount } = renderLandingPage();

    const heroBg = container.querySelector('[data-hero-scene="spatial-5layer"]');
    expect(heroBg).toBeInTheDocument();

    const heroLayers = heroBg?.querySelectorAll('[data-parallax-depth]') ?? [];
    expect(heroLayers).toHaveLength(4);
    expect(Array.from(heroLayers).map((el) => el.getAttribute('data-parallax-depth'))).toEqual([
      '0.1',
      '0.26',
      '0.5',
      '0.85',
    ]);

    expect(heroBg?.querySelector('.hero-ps-sunbeams')).toBeInTheDocument();
    expect(screen.queryByTestId('hero-parallax-motion-toggle')).not.toBeInTheDocument();
    expect(container.querySelector('[data-testid*="parallax-motion-toggle"]')).not.toBeInTheDocument();

    const heroImgs = heroBg?.querySelectorAll('img') ?? [];
    expect(heroImgs).toHaveLength(4);
    heroImgs.forEach((img) => {
      expect(img.getAttribute('alt')?.trim().length).toBeGreaterThan(0);
    });

    unmount();

    // Custom heroImageSrc override falls back cleanly to single-image mode
    const override = render(
      <MemoryRouter>
        <StylecraftLandingPage heroImageSrc="/custom-hero.jpg" />
      </MemoryRouter>
    );
    expect(override.container.querySelector('[data-hero-scene="single-image"]')).toBeInTheDocument();
    expect(override.queryByTestId('hero-parallax-motion-toggle')).not.toBeInTheDocument();
  });

  it('wires transparent WebP cutouts and spatial depth across Pages 3, 4, and 5', async () => {
    const { container } = renderLandingPage();

    await screen.findByRole('heading', { name: /Hostel operations at your fingertips/i }, { timeout: 4000 });

    const featureSrc = readFileSync(
      resolve(process.cwd(), 'src/components/landing/stylecraft/FeaturePillarsSection.tsx'),
      'utf8'
    );
    expect(featureSrc).toContain('cutouts/feature-rooms-beds.webp');
    expect(featureSrc).not.toContain('createEdgeBlendStyle');

    const securitySrc = readFileSync(
      resolve(process.cwd(), 'src/components/landing/stylecraft/SecurityObsessedSection.tsx'),
      'utf8'
    );
    expect(securitySrc).toContain('security-l2-vault-halo.webp');
    expect(securitySrc).toContain('security-l4-emerald-seal.webp');
    expect(securitySrc).not.toContain('mix-blend-multiply');

    const mobileSrc = readFileSync(
      resolve(process.cwd(), 'src/components/landing/stylecraft/MobileAppShowcaseSection.tsx'),
      'utf8'
    );
    expect(mobileSrc).toContain('mobile-l1-obsidian-bg.webp');
    expect(mobileSrc).toContain('mobile-l4-rfid-card.webp');
    expect(mobileSrc).toContain('mobile-l4-qr-tile.webp');
    expect(mobileSrc).not.toContain('mix-blend-lighten');

    const securitySection = container.querySelector('#security');
    expect(securitySection?.querySelectorAll('[data-parallax-depth]')).toHaveLength(3);

    const mobileSection = container.querySelector('#mobile-portal');
    expect(mobileSection?.querySelectorAll('[data-parallax-depth]')).toHaveLength(6);
    expect(mobileSection?.querySelector('.mobile-ps-rimlight')).toBeInTheDocument();
  });

  it('renders geometry-matched section skeletons and fades SkeletonImage on load', () => {
    const { container, unmount } = render(
      <>
        <DashboardShowcaseSkeleton />
        <FeaturePillarsSkeleton />
        <SecurityObsessedSkeleton />
        <MobileAppShowcaseSkeleton />
        <ConnectCtaSkeleton />
        <LandingFooterSkeleton />
      </>
    );

    expect(container.querySelectorAll('[role="status"]')).toHaveLength(6);
    unmount();

    const imgTest = render(
      <SkeletonImage src="/sample-asset.webp" alt="Sample 3D asset" width={120} height={120} />
    );
    const img = screen.getByRole('img', { name: 'Sample 3D asset' });
    expect(img).toHaveClass('opacity-0');
    expect(imgTest.container.querySelector('.animate-pulse')).toBeInTheDocument();

    fireEvent.load(img);
    expect(img).toHaveClass('opacity-100');
    expect(imgTest.container.querySelector('.animate-pulse')).not.toBeInTheDocument();
  });
});
