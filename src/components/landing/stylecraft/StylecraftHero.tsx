import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { ParallaxScene } from '@/components/ParallaxScene';
import { HeroBackground } from './HeroBackground';
import { StylecraftNavbar } from './StylecraftNavbar';
import { TypewriterTagline } from './TypewriterTagline';
import defaultHeroLounge from '@/assets/hero-modern-lounge.jpg';

export interface StylecraftHeroProps {
  imageSrc?: string;
  onConnect?: () => void;
}

export function StylecraftHero({ imageSrc, onConnect }: StylecraftHeroProps) {
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });
  const foregroundY = useTransform(scrollYProgress, [0, 1], [0, -28]);
  const foregroundScale = useTransform(scrollYProgress, [0, 1], [1, 0.94]);
  const foregroundOpacity = useTransform(scrollYProgress, [0, 0.85], [1, 0.45]);
  const useSpatialScene = !imageSrc || imageSrc === defaultHeroLounge;

  const handleConnect = () => {
    if (onConnect) {
      onConnect();
    } else {
      navigate('/connect');
    }
  };

  return (
    <section
      ref={sectionRef}
      className="relative w-full h-full flex-1 rounded-[16px] sm:rounded-[24px] md:rounded-[30px] overflow-hidden flex flex-col justify-between min-h-[420px] sm:min-h-[520px] md:min-h-[600px] shadow-[inset_0_0_80px_rgba(0,0,0,0.18)]"
      aria-label="Hostel IQ Platform Introduction"
    >
      {/* Keep outer card, navbar curved corners, and typography locked (maxTiltDeg=0) while all 5 background layers glide in 3D space */}
      <ParallaxScene
        className="h-full flex-1 flex flex-col"
        stageClassName="w-full h-full flex-1 flex flex-col justify-between overflow-hidden rounded-[inherit]"
        planeClassName="w-full h-full flex-1 flex flex-col justify-between"
        showMotionControl={useSpatialScene}
        controlsPosition="overlay-br"
        motionToggleTestId="hero-parallax-motion-toggle"
        renderLighting={false}
        damping={0.09}
        maxTiltDeg={0}
        perspective={1200}
      >
        {/* 1. 5-Layer Spatial Parallax Hostel Lounge Background & Golden-Hour Lighting */}
        <HeroBackground imageSrc={imageSrc} />

        {/* 2. Top Dual-Pocket Curved Notch Navigation Bar */}
        <StylecraftNavbar onConnect={handleConnect} />

        {/* 3. Centered Editorial Headline, Supporting Text & Compact Rounded CTA */}
        <motion.div
          style={
            shouldReduceMotion
              ? undefined
              : { y: foregroundY, scale: foregroundScale, opacity: foregroundOpacity }
          }
          className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-4 sm:px-8 md:px-12 py-6 sm:py-10 md:py-14 max-w-4xl mx-auto my-auto will-change-transform"
        >
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-3 sm:space-y-4 w-full max-w-4xl"
          >
            {/* Shadcn Badge Eyebrow */}
            <div className="flex justify-center">
              <Badge
                variant="outline"
                className={
                  useSpatialScene
                    ? 'rounded-full border-slate-900/15 bg-white/65 backdrop-blur-md text-slate-900 px-3.5 py-1 text-[11px] sm:text-xs font-semibold tracking-wide shadow-sm'
                    : 'rounded-full border-[#F8E4CB]/45 bg-[#FDF6EC]/15 backdrop-blur-md text-[#FDF6EC] px-3.5 py-1 text-[11px] sm:text-xs font-semibold tracking-wide shadow-sm'
                }
              >
                Modern Hostel Management Platform
              </Badge>
            </div>

            {/* 3 Colored Rotating Typed Taglines (fixed height prevents layout jump) */}
            <TypewriterTagline holdDurationMs={1800} />

            {/* Supporting Description */}
            <p
              className={
                useSpatialScene
                  ? 'text-[13px] xs:text-sm sm:text-base md:text-lg text-slate-900/85 font-medium max-w-2xl mx-auto leading-relaxed drop-shadow-[0_1px_10px_rgba(255,252,246,0.85)] px-1 sm:px-2'
                  : 'text-[13px] xs:text-sm sm:text-base md:text-lg text-[#FDF6EC] font-medium max-w-2xl mx-auto leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] px-1 sm:px-2'
              }
            >
              One platform for managing hostel operations, students, rooms and payments.
            </p>
          </motion.div>

          {/* Compact Signature Rounded CTA Pill */}
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: shouldReduceMotion ? 0 : 0.6,
              delay: shouldReduceMotion ? 0 : 0.15,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="mt-6 sm:mt-8 md:mt-10"
          >
            <button
              onClick={handleConnect}
              type="button"
              className="group inline-flex items-center gap-3.5 pl-6 pr-2.5 py-2 sm:py-2.5 bg-[#E8503A] hover:bg-[#D43F2A] text-white rounded-full font-semibold text-xs sm:text-sm tracking-wide shadow-xl shadow-[#E8503A]/30 hover:shadow-2xl hover:shadow-[#E8503A]/40 hover:scale-[1.03] active:scale-[0.98] transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 focus-visible:ring-offset-[#EFE5D6]"
              aria-label="Connect With Us"
            >
              <span>Connect With Us</span>
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white text-[#E8503A] flex items-center justify-center transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shadow-sm landing-cta-arrow">
                <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" aria-hidden="true" />
              </span>
            </button>
          </motion.div>
        </motion.div>

        {/* Bottom spacer for aesthetic vertical equilibrium & overlay 3D motion control clearance */}
        <div className="h-[44px] sm:h-[52px] md:h-[60px] pointer-events-none" />
      </ParallaxScene>
    </section>
  );
}
