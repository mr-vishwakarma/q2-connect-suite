import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import {
  DEFAULT_FALLBACK_SCROLL_TO,
  SmoothScrollContext,
  isPublicSmoothScrollPath,
  lenisEaseOutExpo,
  shouldPreventLenisScroll,
  type SmoothScrollToOptions,
} from '@/lib/smoothScroll';

export interface SmoothScrollProviderProps {
  children: ReactNode;
  /** Duration of wheel inertia in seconds (default 0.95 — crisp, not sluggish) */
  duration?: number;
  /** Wheel speed multiplier (default 1.0) */
  wheelMultiplier?: number;
}

/**
 * Single root-level Lenis smooth-scroll provider for public landing pages.
 * - Creates at most ONE Lenis instance across the entire app lifecycle.
 * - Disabled automatically on authenticated dashboards (/admin, /student, /super-admin),
 *   auth screens, coarse-pointer touch devices (Android/iOS native momentum), and
 *   when `prefers-reduced-motion: reduce` is enabled.
 * - Cleans up its single requestAnimationFrame loop and destroys the instance on unmount
 *   or when leaving a public route.
 */
export function SmoothScrollProvider({
  children,
  duration = 0.95,
  wheelMultiplier = 1.0,
}: SmoothScrollProviderProps) {
  const { pathname } = useLocation();
  const lenisRef = useRef<Lenis | null>(null);
  const [lenisInstance, setLenisInstance] = useState<Lenis | null>(null);
  const [envAllowsLenis, setEnvAllowsLenis] = useState<boolean>(false);

  // Track reduced-motion & pointer capability dynamically
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      setEnvAllowsLenis(false);
      return;
    }

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarsePointerQuery = window.matchMedia('(pointer: coarse)');
    const noHoverQuery = window.matchMedia('(hover: none)');

    const evaluate = () => {
      const reduced = reducedMotionQuery.matches;
      const isTouchPrimary = coarsePointerQuery.matches && noHoverQuery.matches;
      const isCoarseOnly = coarsePointerQuery.matches;
      // Preserve native inertial momentum on mobile/tablet touch browsers
      setEnvAllowsLenis(!reduced && !isTouchPrimary && !isCoarseOnly);
    };

    evaluate();

    const listeners: Array<MediaQueryList> = [reducedMotionQuery, coarsePointerQuery, noHoverQuery];
    listeners.forEach((mq) => {
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', evaluate);
      }
    });

    return () => {
      listeners.forEach((mq) => {
        if (typeof mq.removeEventListener === 'function') {
          mq.removeEventListener('change', evaluate);
        }
      });
    };
  }, []);

  const routeEnabled = isPublicSmoothScrollPath(pathname);
  const shouldRun = routeEnabled && envAllowsLenis;

  useEffect(() => {
    if (!shouldRun) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
        setLenisInstance(null);
      }
      return;
    }

    const lenis = new Lenis({
      duration,
      easing: lenisEaseOutExpo,
      smoothWheel: true,
      syncTouch: false,
      wheelMultiplier,
      touchMultiplier: 1,
      autoResize: true,
      prevent: (node) => shouldPreventLenisScroll(node),
    });

    lenisRef.current = lenis;
    setLenisInstance(lenis);

    let rafId = 0;
    const onRaf = (time: number) => {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(onRaf);
    };
    rafId = window.requestAnimationFrame(onRaf);

    return () => {
      window.cancelAnimationFrame(rafId);
      lenis.destroy();
      if (lenisRef.current === lenis) {
        lenisRef.current = null;
        setLenisInstance(null);
      }
    };
  }, [duration, shouldRun, wheelMultiplier]);

  const scrollTo = useCallback(
    (target: string | number | HTMLElement, options?: SmoothScrollToOptions) => {
      const activeLenis = lenisRef.current;
      if (activeLenis) {
        activeLenis.scrollTo(target, {
          offset: options?.offset ?? 0,
          immediate: options?.immediate ?? false,
          duration: options?.duration,
        });
        return;
      }
      DEFAULT_FALLBACK_SCROLL_TO(target, options);
    },
    []
  );

  const contextValue = useMemo(
    () => ({
      lenis: lenisInstance,
      isActive: Boolean(lenisInstance),
      scrollTo,
    }),
    [lenisInstance, scrollTo]
  );

  return (
    <SmoothScrollContext.Provider value={contextValue}>
      {children}
    </SmoothScrollContext.Provider>
  );
}
