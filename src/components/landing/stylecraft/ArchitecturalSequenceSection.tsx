import { useEffect, useRef, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';

const BUILDING_ASSET = '/assets/hostel-3d-building.png';

/**
 * Architectural Scroll Section
 * Uses an HTML5 DPR-aware canvas with sticky positioning to scrub a smooth,
 * bidirectional architectural reveal on scroll while retaining the final frame cleanly
 * into the Dashboard Showcase below. Respects prefers-reduced-motion.
 */
export function ArchitecturalSequenceSection() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const progressRef = useRef<number>(0);

  const [isLoaded, setIsLoaded] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const drawCanvas = (progress: number) => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const targetWidth = Math.round(rect.width * dpr);
    const targetHeight = Math.round(rect.height * dpr);
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    // Smooth ease-out progression with subtle scale & elevation settle
    const clamped = Math.max(0, Math.min(1, progress));
    const eased = 1 - Math.pow(1 - clamped, 3);
    const scale = 0.86 + eased * 0.14;
    const offsetY = (1 - eased) * 28;
    const alpha = 0.25 + eased * 0.75;

    const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    const boxAspect = rect.width / Math.max(1, rect.height);

    let drawW = rect.width * 0.92;
    let drawH = drawW / imgAspect;
    if (boxAspect > imgAspect) {
      drawH = rect.height * 0.86;
      drawW = drawH * imgAspect;
    }

    drawW *= scale;
    drawH *= scale;

    const x = (rect.width - drawW) / 2;
    const y = (rect.height - drawH) / 2 + offsetY;

    ctx.globalAlpha = alpha;
    ctx.drawImage(img, x, y, drawW, drawH);
    ctx.restore();
  };

  useEffect(() => {
    const img = new Image();
    img.src = BUILDING_ASSET;
    img.decoding = 'async';
    img.onload = () => {
      imageRef.current = img;
      setIsLoaded(true);
      drawCanvas(prefersReducedMotion ? 1 : progressRef.current);
    };
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (prefersReducedMotion || !isLoaded) return;

    const updateFromScroll = () => {
      const container = containerRef.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const scrollable = Math.max(1, container.offsetHeight - window.innerHeight);
      const raw = -rect.top / scrollable;
      const progress = Math.max(0, Math.min(1, raw));
      progressRef.current = progress;
      drawCanvas(progress);
    };

    const onScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        updateFromScroll();
      });
    };

    updateFromScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [prefersReducedMotion, isLoaded]);

  return (
    <section
      ref={containerRef}
      className="relative w-full bg-white select-none"
      style={{ minHeight: prefersReducedMotion ? '70vh' : '165vh' }}
      aria-label="Hosteliq Architectural Overview"
    >
      <div className="sticky top-0 h-[88vh] sm:h-[92vh] w-full flex flex-col items-center justify-center px-4 sm:px-8 overflow-hidden bg-white">
        {!isLoaded && (
          <Skeleton className="w-full max-w-2xl h-[55vh] rounded-3xl bg-slate-100" />
        )}

        {prefersReducedMotion ? (
          <img
            src={BUILDING_ASSET}
            alt="Architectural visualization of a multi-story hostel property managed by Hosteliq"
            width={1024}
            height={1024}
            loading="lazy"
            decoding="async"
            className="max-h-[75vh] w-auto object-contain"
          />
        ) : (
          <canvas
            ref={canvasRef}
            className="w-full max-w-4xl h-[70vh] sm:h-[78vh] transition-opacity duration-300"
            style={{ opacity: isLoaded ? 1 : 0 }}
            aria-label="Architectural model of a connected hostel building"
          />
        )}
      </div>

      {/* Gentle buffer before Dashboard Showcase handoff */}
      <div className="h-8 sm:h-12 bg-gradient-to-b from-white to-[#F8FAFC] pointer-events-none" />
    </section>
  );
}
