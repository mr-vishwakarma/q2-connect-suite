import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Compass, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ParallaxContext,
  type ParallaxContextValue,
  type ParallaxLayerConfig,
  type ParallaxVector,
} from './parallaxContext';
import { usePointerParallax } from './usePointerParallax';
import { useDeviceOrientation } from './useDeviceOrientation';
import './parallaxScene.css';

export interface ParallaxSceneProps {
  children: ReactNode;
  className?: string;
  stageClassName?: string;
  planeClassName?: string;
  showMotionControl?: boolean;
  controlsClassName?: string;
  controlsPosition?: 'below' | 'overlay-br';
  motionToggleTestId?: string;
  renderLighting?: boolean;
  damping?: number;
  maxTiltDeg?: number;
  perspective?: number;
  ariaLabel?: string;
}

interface RegisteredLayerEntry {
  config: ParallaxLayerConfig;
  element: HTMLElement;
}

const SETTLE_EPSILON = 0.002;

function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function applyLayerTransform(
  entry: RegisteredLayerEntry,
  x: number,
  y: number
): void {
  const { config, element } = entry;
  const direction = config.invert ? -1 : 1;
  const maxMove = config.maxMove ?? 18;
  const maxRotate = config.maxRotate ?? 0;

  const tx = x * maxMove * config.depth * direction;
  const ty = y * maxMove * config.depth * direction;
  const rx = -y * maxRotate * direction;
  const ry = x * maxRotate * direction;

  element.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
}

/**
 * Spatial 3D parallax stage driven by ONE central requestAnimationFrame loop.
 * - Interpolates `current -> target` smoothly and auto-pauses when settled (< 0.002),
 *   when `document.hidden` is true, when scrolled out of view, or when
 *   `prefers-reduced-motion: reduce` is active.
 * - Writes transforms and directional lighting CSS variables directly to DOM nodes
 *   for zero React re-renders per pointer or sensor event.
 */
export function ParallaxScene({
  children,
  className,
  stageClassName,
  planeClassName,
  showMotionControl = false,
  controlsClassName,
  controlsPosition = 'below',
  motionToggleTestId = 'parallax-motion-toggle',
  renderLighting = true,
  damping = 0.1,
  maxTiltDeg = 3.5,
  perspective = 1100,
  ariaLabel,
}: ParallaxSceneProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<Map<string, RegisteredLayerEntry>>(new Map());
  const targetRef = useRef<ParallaxVector>({ x: 0, y: 0 });
  const currentRef = useRef<ParallaxVector>({ x: 0, y: 0 });
  const rafIdRef = useRef<number | null>(null);
  const isInViewRef = useRef<boolean>(true);
  const isHiddenRef = useRef<boolean>(
    typeof document !== 'undefined' ? Boolean(document.hidden) : false
  );
  const dampingRef = useRef(damping);
  const maxTiltDegRef = useRef(maxTiltDeg);

  dampingRef.current = damping;
  maxTiltDegRef.current = maxTiltDeg;

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(
    getPrefersReducedMotion
  );
  const reducedMotionRef = useRef(prefersReducedMotion);
  reducedMotionRef.current = prefersReducedMotion;

  const resetDomTransforms = useCallback(() => {
    const stage = stageRef.current;
    if (stage) {
      stage.style.setProperty('--ps-lx', '50%');
      stage.style.setProperty('--ps-ly', '35%');
      stage.style.setProperty('--ps-light-opacity', '0');
    }
    if (planeRef.current) {
      planeRef.current.style.transform = '';
    }
    layersRef.current.forEach(({ element }) => {
      element.style.transform = '';
    });
  }, []);

  const applyFrame = useCallback((x: number, y: number) => {
    const stage = stageRef.current;
    if (stage) {
      const lx = 50 + x * 40;
      const ly = 35 + y * 35;
      const magnitude = Math.min(1, Math.hypot(x, y));
      stage.style.setProperty('--ps-lx', `${lx.toFixed(2)}%`);
      stage.style.setProperty('--ps-ly', `${ly.toFixed(2)}%`);
      stage.style.setProperty('--ps-light-opacity', (magnitude * 0.85).toFixed(3));
    }

    const plane = planeRef.current;
    if (plane) {
      const tilt = maxTiltDegRef.current;
      if (tilt !== 0) {
        const rx = -y * tilt;
        const ry = x * tilt;
        plane.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      } else {
        plane.style.transform = '';
      }
    }

    layersRef.current.forEach((entry) => {
      applyLayerTransform(entry, x, y);
    });
  }, []);

  const pauseLoop = useCallback(() => {
    if (rafIdRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const stepRef = useRef<() => void>(() => {});
  stepRef.current = () => {
    rafIdRef.current = null;
    if (reducedMotionRef.current || isHiddenRef.current || !isInViewRef.current) {
      return;
    }

    const target = targetRef.current;
    const current = currentRef.current;
    const k = Math.min(1, Math.max(0.01, dampingRef.current));

    const dx = target.x - current.x;
    const dy = target.y - current.y;

    if (Math.abs(dx) < SETTLE_EPSILON && Math.abs(dy) < SETTLE_EPSILON) {
      current.x = target.x;
      current.y = target.y;
      applyFrame(current.x, current.y);
      return;
    }

    current.x += dx * k;
    current.y += dy * k;
    applyFrame(current.x, current.y);
    rafIdRef.current = window.requestAnimationFrame(stepRef.current);
  };

  const scheduleFrame = useCallback(() => {
    if (
      typeof window === 'undefined' ||
      rafIdRef.current !== null ||
      reducedMotionRef.current ||
      isHiddenRef.current ||
      !isInViewRef.current
    ) {
      return;
    }
    rafIdRef.current = window.requestAnimationFrame(stepRef.current);
  }, []);

  const registerLayer = useCallback(
    (config: ParallaxLayerConfig, element: HTMLElement) => {
      const entry: RegisteredLayerEntry = { config, element };
      layersRef.current.set(config.id, entry);
      if (!reducedMotionRef.current) {
        const { x, y } = currentRef.current;
        if (x !== 0 || y !== 0) {
          applyLayerTransform(entry, x, y);
        }
      }
    },
    []
  );

  const unregisterLayer = useCallback((id: string) => {
    const existing = layersRef.current.get(id);
    if (existing) {
      existing.element.style.transform = '';
      layersRef.current.delete(id);
    }
  }, []);

  const motionEnabled = !prefersReducedMotion;

  usePointerParallax({
    containerRef: stageRef,
    targetRef,
    enabled: motionEnabled,
    onActivity: scheduleFrame,
  });

  const {
    status: motionStatus,
    enableMotion,
    disableMotion,
    recalibrate,
    message: motionMessage,
  } = useDeviceOrientation({
    targetRef,
    enabled: motionEnabled,
    // Auto-start immediately on Android/non-iOS; on iOS, unlock silently on first tap
    // when no explicit manual toggle button is rendered.
    autoStart: motionEnabled && !showMotionControl,
    unlockOnFirstGesture: motionEnabled && !showMotionControl,
    onActivity: scheduleFrame,
  });

  // Track `prefers-reduced-motion: reduce` live changes.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => {
      setPrefersReducedMotion(mediaQuery.matches);
    };
    syncPreference();

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncPreference);
      return () => {
        mediaQuery.removeEventListener('change', syncPreference);
      };
    }
    return undefined;
  }, []);

  // Pause and clear transforms immediately when reduced motion activates.
  useEffect(() => {
    if (prefersReducedMotion) {
      pauseLoop();
      targetRef.current.x = 0;
      targetRef.current.y = 0;
      currentRef.current.x = 0;
      currentRef.current.y = 0;
      resetDomTransforms();
    }
  }, [pauseLoop, prefersReducedMotion, resetDomTransforms]);

  // Pause when document tab is hidden; resume if unsettled on return.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      isHiddenRef.current = Boolean(document.hidden);
      if (isHiddenRef.current) {
        pauseLoop();
        return;
      }
      const dx = Math.abs(targetRef.current.x - currentRef.current.x);
      const dy = Math.abs(targetRef.current.y - currentRef.current.y);
      if (dx >= SETTLE_EPSILON || dy >= SETTLE_EPSILON) {
        scheduleFrame();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [pauseLoop, scheduleFrame]);

  // Pause when scrolled outside viewport.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isInViewRef.current = entry.isIntersecting;
        if (!entry.isIntersecting) {
          pauseLoop();
          return;
        }
        const dx = Math.abs(targetRef.current.x - currentRef.current.x);
        const dy = Math.abs(targetRef.current.y - currentRef.current.y);
        if (dx >= SETTLE_EPSILON || dy >= SETTLE_EPSILON) {
          scheduleFrame();
        }
      },
      { threshold: 0 }
    );

    observer.observe(stage);
    return () => {
      observer.disconnect();
    };
  }, [pauseLoop, scheduleFrame]);

  // Guarantee rAF cancellation on unmount.
  useEffect(() => {
    return () => {
      pauseLoop();
    };
  }, [pauseLoop]);

  const contextValue = useMemo<ParallaxContextValue>(
    () => ({
      registerLayer,
      unregisterLayer,
      active: motionEnabled,
    }),
    [motionEnabled, registerLayer, unregisterLayer]
  );

  const stageStyle = useMemo(
    () =>
      ({
        '--ps-perspective': `${perspective}px`,
      }) as CSSProperties,
    [perspective]
  );

  const handleToggleMotion = useCallback(() => {
    if (prefersReducedMotion) return;
    if (motionStatus === 'granted') {
      disableMotion();
      return;
    }
    if (motionStatus === 'denied' || motionStatus === 'unsupported') {
      return;
    }
    void enableMotion();
  }, [disableMotion, enableMotion, motionStatus, prefersReducedMotion]);

  const isToggleDisabled =
    prefersReducedMotion || motionStatus === 'denied' || motionStatus === 'unsupported';

  const buttonLabel = prefersReducedMotion
    ? '3D Motion Off'
    : motionStatus === 'granted'
      ? '3D Motion On'
      : 'Enable 3D Motion';

  const liveStatusText = prefersReducedMotion
    ? 'Reduced motion active — parallax paused'
    : motionMessage;

  const controlsBlock = showMotionControl ? (
    <div
      className={cn(
        'ps-controls',
        controlsPosition === 'overlay-br' && 'ps-controls-overlay-br',
        controlsClassName
      )}
    >
      <button
        type="button"
        data-testid={motionToggleTestId}
        data-state={prefersReducedMotion ? 'reduced' : motionStatus}
        aria-pressed={motionStatus === 'granted' && !prefersReducedMotion}
        disabled={isToggleDisabled}
        onClick={handleToggleMotion}
        className="ps-motion-toggle"
      >
        {motionStatus === 'granted' && !prefersReducedMotion ? (
          <span aria-hidden="true" className="ps-status-dot" />
        ) : (
          <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{buttonLabel}</span>
      </button>

      {motionStatus === 'granted' && !prefersReducedMotion && (
        <button
          type="button"
          onClick={recalibrate}
          className="ps-recalibrate-btn"
          aria-label="Recalibrate 3D motion center"
        >
          <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Recenter</span>
        </button>
      )}

      <span
        aria-live="polite"
        className={
          motionStatus === 'granted' && !prefersReducedMotion
            ? 'sr-only'
            : 'ps-status-note'
        }
      >
        {liveStatusText}
      </span>
    </div>
  ) : null;

  return (
    <ParallaxContext.Provider value={contextValue}>
      <div className={cn('relative w-full', className)}>
        <div
          ref={stageRef}
          className={cn('ps-stage', stageClassName)}
          style={stageStyle}
          aria-label={ariaLabel}
          role={ariaLabel ? 'region' : undefined}
        >
          <div ref={planeRef} className={cn('ps-plane', planeClassName)}>
            {children}
          </div>
          {renderLighting && !prefersReducedMotion && (
            <div aria-hidden="true" className="ps-lighting" />
          )}
          {controlsPosition === 'overlay-br' && controlsBlock}
        </div>

        {controlsPosition === 'below' && controlsBlock}
      </div>
    </ParallaxContext.Provider>
  );
}
