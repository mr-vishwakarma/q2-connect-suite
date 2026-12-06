import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { StylecraftHero } from './StylecraftHero';
import { BlackTransitionSection } from './BlackTransitionSection';
import { ArchitecturalSequenceSection } from './ArchitecturalSequenceSection';
import { DashboardShowcaseSection } from './DashboardShowcaseSection';
import { PlatformOverviewSection } from './PlatformOverviewSection';
import { FeaturesCarouselSection } from './FeaturesCarouselSection';
import { HowItWorksSection } from './HowItWorksSection';
import { AboutSection } from './AboutSection';
import { ConnectCtaSection } from './ConnectCtaSection';
import { LandingFooter } from './LandingFooter';
import defaultHeroLounge from '@/assets/hero-modern-lounge.jpg';

export interface StylecraftLandingPageProps {
  heroImageSrc?: string;
}

export function StylecraftLandingPage({ heroImageSrc }: StylecraftLandingPageProps) {
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'Hostel IQ — A Smarter Way to Manage Your Hostel';
  }, []);

  const activeImage = heroImageSrc || defaultHeroLounge || '/assets/hero-modern-lounge.jpg';

  const handleConnect = () => {
    navigate('/connect');
  };

  return (
    <div className="min-h-screen w-full bg-[#E2E6EA] flex flex-col antialiased font-sans selection:bg-[#E8503A] selection:text-white overflow-x-clip">
      {/* Stage 1: Preserved Hero Card Frame */}
      <div className="w-full h-[100dvh] min-h-[100dvh] flex flex-col items-center justify-start sm:justify-center p-1.5 sm:p-3 md:p-4 lg:p-5 box-border">
        <div className="w-full h-full max-w-[1680px] flex-1 flex flex-col bg-white rounded-[20px] xs:rounded-[24px] sm:rounded-[34px] md:rounded-[40px] p-1.5 sm:p-2.5 md:p-3 lg:p-3.5 shadow-[0_25px_60px_-15px_rgba(15,23,42,0.12)] border border-white/80 transition-all duration-300 overflow-hidden">
          <StylecraftHero
            imageSrc={activeImage}
            onConnect={handleConnect}
          />
        </div>
      </div>

      {/* Remaining Landing Sections */}
      <main className="w-full flex flex-col">
        {/* Stage 2: Black Transition & White Architectural Scroll Sequence */}
        <BlackTransitionSection />
        <ArchitecturalSequenceSection />

        {/* Stage 3: Dashboard Showcase */}
        <DashboardShowcaseSection />

        {/* Stage 4: Platform Overview (#platform) */}
        <PlatformOverviewSection />

        {/* Stage 5: Interactive Features Carousel (#features) */}
        <FeaturesCarouselSection />

        {/* Stage 6: How Hosteliq Works */}
        <HowItWorksSection />

        {/* Stage 7: About Hosteliq (#about) */}
        <AboutSection />

        {/* Stage 8: Connect With Us CTA */}
        <ConnectCtaSection />
      </main>

      {/* Stage 9: Footer */}
      <LandingFooter />
    </div>
  );
}
