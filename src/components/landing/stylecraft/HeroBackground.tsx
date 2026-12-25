import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ParallaxLayer } from '@/components/ParallaxScene';
import defaultHeroLounge from '@/assets/hero-modern-lounge.jpg';
import heroL1Exterior from '@/assets/landing/hero-parallax/hero-l1-exterior.webp';
import heroL2Architecture from '@/assets/landing/hero-parallax/hero-l2-architecture.webp';
import heroL3Furniture from '@/assets/landing/hero-parallax/hero-l3-furniture.webp';
import heroL4Foreground from '@/assets/landing/hero-parallax/hero-l4-foreground.webp';

export interface HeroBackgroundProps {
  /**
   * Optional custom override image path or URL.
   * When omitted (or equal to the legacy default), renders the bespoke
   * 5-layer iPhone-style spatial 3D parallax hostel lounge scene.
   */
  imageSrc?: string;
  altText?: string;
  overlayOpacity?: number;
}

export function HeroBackground({
  imageSrc,
  altText = 'Modern hostel lounge interior with minimalist architecture, comfortable seating, warm lighting and indoor plants',
  overlayOpacity,
}: HeroBackgroundProps) {
  const useSpatialScene = !imageSrc || imageSrc === defaultHeroLounge;
  const resolvedOverlayOpacity = overlayOpacity ?? (useSpatialScene ? 0 : 0.12);
  const resolvedSrc = imageSrc || defaultHeroLounge;
  const shouldReduceMotion = useReducedMotion();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: wrapperRef,
    offset: ['start start', 'end start'],
  });

  const y = useTransform(scrollYProgress, [0, 1], ['-3%', '9%']);
  const scale = useTransform(scrollYProgress, [0, 1], [1.03, 1.12]);

  const handleLayerError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const target = e.currentTarget;
    if (target.dataset.fallbackApplied === '1') return;
    target.dataset.fallbackApplied = '1';
    if (target.src !== defaultHeroLounge) {
      target.src = defaultHeroLounge;
    }
  };

  return (
    <div
      ref={wrapperRef}
      data-hero-scene={useSpatialScene ? 'spatial-5layer' : 'single-image'}
      className="absolute inset-0 w-full h-full select-none pointer-events-none overflow-hidden bg-[#EAE0D2]"
    >
      {/*
        Scroll-linked vertical drift + slight oversizing ensures 3D spatial parallax
        (up to ±32px and ±2° on Layer 4) never reveals container edges.
      */}
      <motion.div
        className="absolute inset-0 w-full h-full z-0 will-change-transform"
        style={shouldReduceMotion ? undefined : { y, scale }}
      >
        {useSpatialScene ? (
          <>
            {/* Layer 1 — Far Outdoor Campus Greenery (visible through walnut windows) */}
            <ParallaxLayer
              depth={0.1}
              maxMove={8}
              maxRotate={0}
              className="absolute -inset-[5%] w-[110%] h-[110%] z-[1]"
            >
              <img
                src={heroL1Exterior}
                alt="Sunlit green campus garden foliage seen softly through the hostel lounge windows"
                width={1600}
                height={900}
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover object-center"
                onError={handleLayerError}
              />
            </ParallaxLayer>

            {/* Layer 2 — Empty Architectural Shell (sunlit ivory-sand wall + alpha-cutout windows, LCP element) */}
            <ParallaxLayer
              depth={0.26}
              maxMove={14}
              maxRotate={0.5}
              className="absolute -inset-[5%] w-[110%] h-[110%] z-[2]"
            >
              <img
                src={heroL2Architecture}
                alt="Warm minimalist hostel lounge architecture with sunlit ivory-sand plaster wall, charcoal door, oak floor, and walnut-framed windows"
                width={1600}
                height={900}
                loading="eager"
                {...({ fetchpriority: 'high' } as Record<string, string>)}
                decoding="sync"
                className="w-full h-full object-cover object-center"
                onError={handleLayerError}
              />
            </ParallaxLayer>

            {/* Layer 3 — Midground Lounge Furniture Island */}
            <ParallaxLayer
              depth={0.5}
              maxMove={22}
              maxRotate={1.2}
              className="absolute -inset-[5%] w-[110%] h-[110%] z-[3]"
            >
              <img
                src={heroL3Furniture}
                alt="Charcoal modular lounge sofa with textured cream cushions, walnut coffee table, cognac leather poufs, woven rug, and arched brass floor lamp"
                width={1600}
                height={900}
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover object-center"
                onError={handleLayerError}
              />
            </ParallaxLayer>

            {/* Layer 4 — Foreground Framing Foliage & Lounge Chair Edge */}
            <ParallaxLayer
              depth={0.85}
              maxMove={32}
              maxRotate={2}
              className="absolute -inset-[5%] w-[110%] h-[110%] z-[4]"
            >
              <img
                src={heroL4Foreground}
                alt="Close-range potted Dracaena plant and cognac leather lounge chair framing the hostel interior"
                width={1600}
                height={900}
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover object-center"
                onError={handleLayerError}
              />
            </ParallaxLayer>
          </>
        ) : (
          <img
            src={resolvedSrc}
            alt={altText}
            width={1024}
            height={540}
            loading="eager"
            {...({ fetchpriority: 'high' } as Record<string, string>)}
            decoding="sync"
            className="absolute inset-0 w-full h-full object-cover object-center"
            onError={handleLayerError}
          />
        )}
      </motion.div>

      {/* Layer 5 — Dynamic Golden-Hour Sunbeams & Ambient Lighting (pure CSS, reacts to --ps-lx/--ps-ly) */}
      {useSpatialScene && <div aria-hidden="true" className="hero-ps-sunbeams" />}

      {/* Subtle top vignette for navbar contrast */}
      <div
        className={`absolute inset-x-0 top-0 h-28 z-[7] ${
          useSpatialScene
            ? 'bg-gradient-to-b from-black/20 via-black/6 to-transparent'
            : 'bg-gradient-to-b from-black/40 via-black/15 to-transparent'
        }`}
      />

      {/* Optional center contrast wash (0 on bright sunlit spatial hero; 0.12 on custom override photo) */}
      {resolvedOverlayOpacity > 0 && (
        <div
          className="absolute inset-0 bg-black z-[7]"
          style={{ opacity: resolvedOverlayOpacity }}
        />
      )}

      {/* Subtle bottom vignette to ground the oak floor */}
      <div
        className={`absolute inset-x-0 bottom-0 h-28 z-[7] ${
          useSpatialScene
            ? 'bg-gradient-to-t from-black/24 via-black/8 to-transparent'
            : 'bg-gradient-to-t from-black/40 via-black/10 to-transparent'
        }`}
      />
    </div>
  );
}
