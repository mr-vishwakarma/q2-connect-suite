import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import defaultHeroLounge from '@/assets/hero-modern-lounge.jpg';

export interface HeroBackgroundProps {
  /**
   * Configurable background image path or URL.
   * Defaults to the bundled local asset hero-modern-lounge.jpg.
   * Can be easily swapped when final hostel photography is provided.
   */
  imageSrc?: string;
  altText?: string;
  overlayOpacity?: number;
}

export function HeroBackground({
  imageSrc,
  altText = 'Modern hostel lounge interior with minimalist architecture, comfortable seating, warm lighting and indoor plants',
  overlayOpacity = 0.12,
}: HeroBackgroundProps) {
  const resolvedSrc = imageSrc || defaultHeroLounge;
  const shouldReduceMotion = useReducedMotion();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: wrapperRef,
    offset: ['start start', 'end start'],
  });

  const y = useTransform(scrollYProgress, [0, 1], ['-3%', '10%']);
  const scale = useTransform(scrollYProgress, [0, 1], [1.04, 1.14]);

  return (
    <div
      ref={wrapperRef}
      className="absolute inset-0 w-full h-full select-none pointer-events-none overflow-hidden bg-[#2A2624]"
    >
      {/*
        Subtle scroll-linked parallax wrapper (disabled under reduced motion).
        Slightly oversized scale ensures vertical drift never reveals background edges.
      */}
      <motion.div
        className="absolute inset-0 w-full h-full z-0 will-change-transform"
        style={shouldReduceMotion ? undefined : { y, scale }}
      >
        <img
          src={resolvedSrc}
          alt={altText}
          width={1024}
          height={540}
          loading="eager"
          {...({ fetchpriority: 'high' } as Record<string, string>)}
          decoding="sync"
          className="absolute inset-0 w-full h-full object-cover object-center"
          onError={(e) => {
            const target = e.currentTarget;
            if (target.src !== defaultHeroLounge) {
              target.src = defaultHeroLounge;
            }
          }}
        />
      </motion.div>

      {/* Subtle top vignette for navbar contrast (subtle, non-intrusive) */}
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/40 via-black/15 to-transparent z-[1]" />

      {/* Gentle center contrast wash so the warm room lighting stays bright and visible */}
      {overlayOpacity > 0 && (
        <div
          className="absolute inset-0 bg-black z-[1]"
          style={{ opacity: overlayOpacity }}
        />
      )}

      {/* Subtle bottom vignette to ground the floor */}
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/40 via-black/10 to-transparent z-[1]" />
    </div>
  );
}
