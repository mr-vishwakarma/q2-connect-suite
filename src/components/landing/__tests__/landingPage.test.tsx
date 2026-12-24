import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StylecraftLandingPage } from '@/components/landing/stylecraft/StylecraftLandingPage';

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

    expect(
      screen.getByRole('heading', { name: /A Smarter Way to Manage Your Hostel/i })
    ).toBeInTheDocument();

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
});
