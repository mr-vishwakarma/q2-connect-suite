import { Suspense, lazy } from 'react';
import { useNavigate } from 'react-router-dom';
import { MotionConfig, motion, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import { StylecraftHero } from './StylecraftHero';
import { SeoHead } from '@/components/seo/SeoHead';
import {
  ConnectCtaSkeleton,
  DashboardShowcaseSkeleton,
  FeaturePillarsSkeleton,
  LandingFooterSkeleton,
  MobileAppShowcaseSkeleton,
  SecurityObsessedSkeleton,
} from './LandingSectionSkeletons';

// Defer below-the-fold sections so above-the-fold Hero & Navbar paint instantaneously on first load
const DashboardShowcaseSection = lazy(() =>
  import('./DashboardShowcaseSection').then((m) => ({ default: m.DashboardShowcaseSection }))
);
const FeaturePillarsSection = lazy(() =>
  import('./FeaturePillarsSection').then((m) => ({ default: m.FeaturePillarsSection }))
);
const SecurityObsessedSection = lazy(() =>
  import('./SecurityObsessedSection').then((m) => ({ default: m.SecurityObsessedSection }))
);
const MobileAppShowcaseSection = lazy(() =>
  import('./MobileAppShowcaseSection').then((m) => ({ default: m.MobileAppShowcaseSection }))
);
const ConnectCtaSection = lazy(() =>
  import('./ConnectCtaSection').then((m) => ({ default: m.ConnectCtaSection }))
);
const LandingFooter = lazy(() =>
  import('./LandingFooter').then((m) => ({ default: m.LandingFooter }))
);

function LandingScrollProgress() {
  const { scrollYProgress } = useScroll();
  const shouldReduceMotion = useReducedMotion();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 280,
    damping: 32,
    restDelta: 0.001,
  });

  if (shouldReduceMotion) {
    return null;
  }

  return (
    <motion.div
      aria-hidden="true"
      className="landing-scroll-progress"
      style={{ scaleX }}
    />
  );
}

export interface StylecraftLandingPageProps {
  heroImageSrc?: string;
}

export function StylecraftLandingPage({ heroImageSrc }: StylecraftLandingPageProps) {
  const navigate = useNavigate();

  const handleConnect = () => {
    navigate('/connect');
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen w-full landing-warm-canvas flex flex-col antialiased font-sans selection:bg-[#E8503A] selection:text-white overflow-x-clip">
        <LandingScrollProgress />
        <SeoHead
          title="Hosteliq — Hostel Management Platform & Top Hostels Near Me Across India"
          description="Hosteliq (hosteliq.in) is India's modern hostel management platform and hostel management system. Explore verified hostels near you across India and automate rooms, fees, admissions & operations."
          keywords="hostel near me, hostel management platform, hostel management system, hostel management software India, verified hostels India, student accommodation management"
          canonicalPath="/"
        />
        {/* Stage 1: Preserved Hero Card Frame (Eager First Paint) */}
        <div className="w-full min-h-[100svh] sm:min-h-[100dvh] flex flex-col items-center justify-start sm:justify-center p-1.5 sm:p-3 md:p-4 lg:p-5 box-border">
          <div className="w-full min-h-[calc(100svh-12px)] sm:min-h-[calc(100dvh-24px)] md:min-h-[calc(100dvh-32px)] lg:min-h-[calc(100dvh-40px)] max-w-[1680px] flex-1 flex flex-col bg-white rounded-[20px] xs:rounded-[24px] sm:rounded-[34px] md:rounded-[40px] p-1.5 sm:p-2.5 md:p-3 lg:p-3.5 shadow-[0_25px_60px_-15px_rgba(15,23,42,0.12)] border border-white/80 transition-all duration-300 overflow-x-clip">
            <StylecraftHero
              imageSrc={heroImageSrc}
              onConnect={handleConnect}
            />
          </div>
        </div>

        {/* Below-the-fold sections hydrated asynchronously with geometry-matched zero-CLS skeletons */}
        <main className="w-full flex flex-col">
          {/* Stage 2: Dashboard Showcase */}
          <Suspense fallback={<DashboardShowcaseSkeleton />}>
            <DashboardShowcaseSection />
          </Suspense>

          {/* Stage 3: Colorful Feature Pillars (#platform) */}
          <Suspense fallback={<FeaturePillarsSkeleton />}>
            <FeaturePillarsSection />
          </Suspense>

          {/* Stage 4: Security Obsessed & Architecture Assurances (#security) */}
          <Suspense fallback={<SecurityObsessedSkeleton />}>
            <SecurityObsessedSection />
          </Suspense>

          {/* Stage 5: Mobile Operations Portal Showcase (#mobile-portal) */}
          <Suspense fallback={<MobileAppShowcaseSkeleton />}>
            <MobileAppShowcaseSection />
          </Suspense>

          {/* Stage 6: Connect With Us CTA */}
          <Suspense fallback={<ConnectCtaSkeleton />}>
            <ConnectCtaSection />
          </Suspense>
        </main>

        {/* Stage 7: Footer */}
        <Suspense fallback={<LandingFooterSkeleton />}>
          <LandingFooter />
        </Suspense>
      </div>
    </MotionConfig>
  );
}
