import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useParallaxContext } from './parallaxContext';

export interface ParallaxLayerProps {
  depth: number;
  maxMove?: number;
  maxRotate?: number;
  invert?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Registers a DOM layer with its enclosing `ParallaxScene` so the central
 * requestAnimationFrame loop drives GPU-composited `translate3d`/`rotate` transforms
 * directly with zero per-layer animation loops or React re-renders.
 */
export function ParallaxLayer({
  depth,
  maxMove = 18,
  maxRotate = 0,
  invert = false,
  className,
  style,
  children,
}: ParallaxLayerProps) {
  const id = useId();
  const layerRef = useRef<HTMLDivElement>(null);
  const context = useParallaxContext();

  const registerLayer = context?.registerLayer;
  const unregisterLayer = context?.unregisterLayer;

  useEffect(() => {
    const element = layerRef.current;
    if (!element || !registerLayer || !unregisterLayer) return;

    registerLayer({ id, depth, maxMove, maxRotate, invert }, element);
    return () => {
      unregisterLayer(id);
    };
  }, [depth, id, invert, maxMove, maxRotate, registerLayer, unregisterLayer]);

  return (
    <div
      ref={layerRef}
      data-parallax-depth={depth}
      className={cn('ps-layer', className)}
      style={style}
    >
      {children}
    </div>
  );
}
