import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import type { ParallaxVector } from './parallaxContext';

export interface UsePointerParallaxOptions {
  containerRef: RefObject<HTMLElement | null>;
  targetRef: MutableRefObject<ParallaxVector>;
  enabled: boolean;
  onActivity?: () => void;
}

interface TouchDragState {
  identifier: number;
  startX: number;
  startY: number;
  mode: 'pending' | 'drag' | 'scroll';
}

const TOUCH_DEADZONE_PX = 6;
const VERTICAL_SCROLL_BIAS = 1.4;
const VERTICAL_SCROLL_THRESHOLD_PX = 10;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Tracks mouse/pen pointer position and single-finger gentle horizontal touch drag
 * relative to `containerRef`, writing normalized `[-1, 1]` coordinates directly
 * into `targetRef.current` with zero React state updates per frame.
 *
 * All touch and scroll listeners are registered with `{ passive: true }` so ordinary
 * vertical page scrolling (`touch-action: pan-y`) is never blocked.
 */
export function usePointerParallax({
  containerRef,
  targetRef,
  enabled,
  onActivity,
}: UsePointerParallaxOptions): void {
  const onActivityRef = useRef(onActivity);
  onActivityRef.current = onActivity;

  const targetRefStable = useRef(targetRef);
  targetRefStable.current = targetRef;

  useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container || typeof window === 'undefined') {
      targetRefStable.current.current.x = 0;
      targetRefStable.current.current.y = 0;
      return;
    }

    let cachedRect: DOMRect | null = null;
    let rectDirty = true;
    let activeTouch: TouchDragState | null = null;

    const getRect = (): DOMRect => {
      if (rectDirty || !cachedRect || cachedRect.width === 0 || cachedRect.height === 0) {
        cachedRect = container.getBoundingClientRect();
        rectDirty = false;
      }
      return cachedRect;
    };

    const markRectDirty = () => {
      rectDirty = true;
    };

    const resetTarget = () => {
      activeTouch = null;
      const target = targetRefStable.current.current;
      if (target.x !== 0 || target.y !== 0) {
        target.x = 0;
        target.y = 0;
        onActivityRef.current?.();
      }
    };

    const handlePointerEnter = () => {
      rectDirty = true;
    };

    const handlePointerMove = (event: PointerEvent) => {
      // Touch input is handled via the passive touch-drag fallback below so vertical scroll stays crisp.
      if (event.pointerType === 'touch') return;

      const rect = getRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      const ny = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);

      if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;

      const target = targetRefStable.current.current;
      target.x = nx;
      target.y = ny;
      onActivityRef.current?.();
    };

    const findTouchById = (touches: TouchList, id: number): Touch | null => {
      for (let i = 0; i < touches.length; i += 1) {
        const touch = touches[i];
        if (touch && touch.identifier === id) {
          return touch;
        }
      }
      return null;
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        activeTouch = null;
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;

      rectDirty = true;
      activeTouch = {
        identifier: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        mode: 'pending',
      };
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (!activeTouch || event.touches.length !== 1) return;

      const touch = findTouchById(event.touches, activeTouch.identifier);
      if (!touch) return;

      const dx = touch.clientX - activeTouch.startX;
      const dy = touch.clientY - activeTouch.startY;

      if (activeTouch.mode === 'pending') {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absY > absX * VERTICAL_SCROLL_BIAS && absY > VERTICAL_SCROLL_THRESHOLD_PX) {
          activeTouch.mode = 'scroll';
          return;
        }
        if (absX < TOUCH_DEADZONE_PX && absY < TOUCH_DEADZONE_PX) {
          return;
        }
        activeTouch.mode = 'drag';
      }

      if (activeTouch.mode !== 'drag') return;

      const rect = getRect();
      const spanX = rect.width > 0 ? Math.max(rect.width * 0.45, 90) : 180;
      const spanY = rect.height > 0 ? Math.max(rect.height * 0.65, 110) : 220;

      const nx = clamp(dx / spanX, -1, 1);
      const ny = clamp(dy / spanY, -1, 1);
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;

      const target = targetRefStable.current.current;
      target.x = nx;
      target.y = ny;
      onActivityRef.current?.();
    };

    const handleTouchEnd = () => {
      resetTarget();
    };

    const handleResize = () => {
      rectDirty = true;
      if (activeTouch && activeTouch.mode === 'scroll') {
        activeTouch = null;
      }
    };

    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(markRectDirty) : null;
    resizeObserver?.observe(container);

    container.addEventListener('pointerenter', handlePointerEnter);
    container.addEventListener('pointermove', handlePointerMove);
    container.addEventListener('pointerleave', resetTarget);
    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: true });
    container.addEventListener('touchend', handleTouchEnd, { passive: true });
    container.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('scroll', markRectDirty, { passive: true });
    window.addEventListener('blur', resetTarget);

    return () => {
      resizeObserver?.disconnect();
      container.removeEventListener('pointerenter', handlePointerEnter);
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', resetTarget);
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', handleTouchEnd);

      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', markRectDirty);
      window.removeEventListener('blur', resetTarget);

      targetRefStable.current.current.x = 0;
      targetRefStable.current.current.y = 0;
    };
  }, [containerRef, enabled]);
}
