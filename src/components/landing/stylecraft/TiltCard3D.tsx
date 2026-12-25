import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { cn } from '@/lib/utils';

export interface TiltCard3DProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  /** Maximum tilt rotation angle in degrees along X/Y axes */
  maxTilt?: number;
  /** CSS perspective distance in pixels */
  perspective?: number;
  /** Render subtle cursor-tracking specular sheen overlay */
  glare?: boolean;
  /** Optional class override for glare layer (e.g. to match chamfer clip-path) */
  glareClassName?: string;
  /** Optional identifier hook for QA/tests */
  'data-tilt-card'?: string;
}

const SPRING_CONFIG = { stiffness: 260, damping: 22, mass: 0.6 };

/**
 * Reusable GPU-composited 3D corner-tilt wrapper.
 * - Uses Framer Motion values + springs so pointer movement causes ZERO React re-renders.
 * - Pushes the hovered corner slightly inward (press-down recess feel).
 * - Exposes CSS custom properties (`--tilt-gx`, `--tilt-gy`, `--tilt-ox`, `--tilt-oy`)
 *   so child artwork and glare layers shift independently in depth.
 * - Automatically disables pointer tilt on touch devices and prefers-reduced-motion.
 */
export function TiltCard3D({
  children,
  className,
  innerClassName,
  maxTilt = 10,
  perspective = 950,
  glare = true,
  glareClassName,
  'data-tilt-card': dataTiltCard,
}: TiltCard3DProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const [canTilt, setCanTilt] = useState(false);

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawScale = useMotionValue(1);

  const rotateX = useSpring(rawRotateX, SPRING_CONFIG);
  const rotateY = useSpring(rawRotateY, SPRING_CONFIG);
  const scale = useSpring(rawScale, SPRING_CONFIG);

  useEffect(() => {
    if (shouldReduceMotion || typeof window === 'undefined' || !window.matchMedia) {
      setCanTilt(false);
      return;
    }
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setCanTilt(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, [shouldReduceMotion]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canTilt || e.pointerType === 'touch' || !outerRef.current) return;
    const rect = outerRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const dx = (px - 0.5) * 2; // -1 (left) .. +1 (right)
    const dy = (py - 0.5) * 2; // -1 (top)  .. +1 (bottom)

    // Press-down recess feel: hovered corner tilts slightly away in 3D space
    rawRotateY.set(dx * maxTilt);
    rawRotateX.set(-dy * maxTilt);
    rawScale.set(1.018);

    outerRef.current.style.setProperty('--tilt-gx', `${(px * 100).toFixed(1)}%`);
    outerRef.current.style.setProperty('--tilt-gy', `${(py * 100).toFixed(1)}%`);
    outerRef.current.style.setProperty('--tilt-ox', `${(-dx * 8).toFixed(2)}px`);
    outerRef.current.style.setProperty('--tilt-oy', `${(-dy * 8).toFixed(2)}px`);
    outerRef.current.style.setProperty('--tilt-glare-opacity', '1');
  };

  const resetTilt = () => {
    rawRotateX.set(0);
    rawRotateY.set(0);
    rawScale.set(1);
    if (outerRef.current) {
      outerRef.current.style.setProperty('--tilt-ox', '0px');
      outerRef.current.style.setProperty('--tilt-oy', '0px');
      outerRef.current.style.setProperty('--tilt-glare-opacity', '0');
    }
  };

  const tiltEnabled = canTilt && !shouldReduceMotion;

  return (
    <div
      ref={outerRef}
      data-tilt-card={dataTiltCard}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      onBlur={resetTilt}
      className={cn('landing-tilt-stage relative h-full', className)}
      style={
        tiltEnabled
          ? ({
              perspective: `${perspective}px`,
              '--tilt-gx': '50%',
              '--tilt-gy': '35%',
              '--tilt-ox': '0px',
              '--tilt-oy': '0px',
              '--tilt-glare-opacity': '0',
            } as React.CSSProperties)
          : undefined
      }
    >
      <motion.div
        className={cn('landing-tilt-plane relative h-full w-full', innerClassName)}
        style={
          tiltEnabled
            ? {
                rotateX,
                rotateY,
                scale,
                transformStyle: 'preserve-3d',
              }
            : undefined
        }
      >
        {children}
        {glare && tiltEnabled && (
          <div aria-hidden="true" className={cn('landing-tilt-glare', glareClassName)} />
        )}
      </motion.div>
    </div>
  );
}
