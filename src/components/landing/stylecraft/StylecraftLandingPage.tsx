import { Suspense, lazy } from 'react';
import { useNavigate } from 'react-router-dom';
import { StylecraftHero } from './StylecraftHero';
import { SeoHead } from '@/components/seo/SeoHead';
import defaultHeroLounge from '@/assets/hero-modern-lounge.jpg';

// Defer below-the-fold sections so above-the-fold Hero & Navbar paint instantaneously on first load
const DashboardShowcaseSection = lazy(() =>
  import('./DashboardShowcaseSection').then((m) => ({ default: m.DashboardShowcaseSection }))
);
const FeaturePillarsSection = lazy(() =>
  import('./FeaturePillarsSection').then((m) => ({ default: m.FeaturePillarsSection }))
);
const FeaturesCarouselSection = lazy(() =>
  import('./FeaturesCarouselSection').then((m) => ({ default: m.FeaturesCarouselSection }))
);
const SecurityObsessedSection = lazy(() =>
  import('./SecurityObsessedSection').then((m) => ({ default: m.SecurityObsessedSection }))
);
const MobileAppShowcaseSection = lazy(() =>
  import('./MobileAppShowcaseSection').then((m) => ({ default: m.MobileAppShowcaseSection }))
);
const HowItWorksSection = lazy(() =>
  import('./HowItWorksSection').then((m) => ({ default: m.HowItWorksSection }))
);
const AboutSection = lazy(() =>
  import('./AboutSection').then((m) => ({ default: m.AboutSection }))
);
const AllIndiaDirectorySeoSection = lazy(() =>
  import('./AllIndiaDirectorySeoSection').then((m) => ({ default: m.AllIndiaDirectorySeoSection }))
);
const ConnectCtaSection = lazy(() =>
  import('./ConnectCtaSection').then((m) => ({ default: m.ConnectCtaSection }))
);
const LandingFooter = lazy(() =>
  import('./LandingFooter').then((m) => ({ default: m.LandingFooter }))
);

export interface StylecraftLandingPageProps {
  heroImageSrc?: string;
}

export function StylecraftLandingPage({ heroImageSrc }: StylecraftLandingPageProps) {
  const navigate = useNavigate();

  const activeImage = heroImageSrc || defaultHeroLounge || '/assets/hero-modern-lounge.jpg';

  const handleConnect = () => {
    navigate('/connect');
  };

  return (
    <div className="min-h-screen w-full bg-[#E2E6EA] flex flex-col antialiased font-sans selection:bg-[#E8503A] selection:text-white overflow-x-clip">
      <SeoHead
        title="Hosteliq — Hostel Management Platform & Top Hostels Near Me Across India"
        description="Hosteliq (hosteliq.in) is India's modern hostel management platform and hostel management system. Explore verified hostels near you across India and automate rooms, fees, admissions & operations."
        keywords="hostel near me, hostel management platform, hostel management system, hostel management software India, verified hostels India, student accommodation management"
        canonicalPath="/"
      />
      {/* Stage 1: Preserved Hero Card Frame (Eager First Paint) */}
      <div className="w-full h-[100dvh] min-h-[100dvh] flex flex-col items-center justify-start sm:justify-center p-1.5 sm:p-3 md:p-4 lg:p-5 box-border">
        <div className="w-full h-full max-w-[1680px] flex-1 flex flex-col bg-white rounded-[20px] xs:rounded-[24px] sm:rounded-[34px] md:rounded-[40px] p-1.5 sm:p-2.5 md:p-3 lg:p-3.5 shadow-[0_25px_60px_-15px_rgba(15,23,42,0.12)] border border-white/80 transition-all duration-300 overflow-hidden">
          <StylecraftHero
            imageSrc={activeImage}
            onConnect={handleConnect}
          />
        </div>
      </div>

      {/* Below-the-fold sections hydrated asynchronously */}
      <Suspense fallback={null}>
        <main className="w-full flex flex-col">
          {/* Stage 2: Dashboard Showcase */}
          <DashboardShowcaseSection />

          {/* Stage 3: Colorful Feature Pillars (#platform) */}
          <FeaturePillarsSection />

          {/* Stage 4: Interactive Features Carousel (#features) */}
          <FeaturesCarouselSection />

          {/* Stage 5: Security Obsessed & Architecture Assurances (#security) */}
          <SecurityObsessedSection />

          {/* Stage 6: Mobile Operations Portal Showcase (#mobile-portal) */}
          <MobileAppShowcaseSection />

          {/* Stage 6: How Hosteliq Works */}
          <HowItWorksSection />

          {/* Stage 7: About Hosteliq (#about) */}
          <AboutSection />

          {/* Stage 7B: All-India Verified Hostels Directory & City Coverage */}
          <AllIndiaDirectorySeoSection />

          {/* Stage 8: Connect With Us CTA */}
          <ConnectCtaSection />
        </main>

        {/* Stage 9: Footer */}
        <LandingFooter />
      </Suspense>
    </div>
  );
}
