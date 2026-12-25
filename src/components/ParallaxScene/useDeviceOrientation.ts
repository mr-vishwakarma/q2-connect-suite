import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { ParallaxVector } from './parallaxContext';

export type MotionSensorStatus = 'idle' | 'unsupported' | 'granted' | 'denied' | 'disabled';

export const MOTION_DENIED_STORAGE_KEY = 'hosteliq:3d-motion-denied';

const MAX_RELATIVE_TILT_DEG = 20;
const SMOOTHING_ALPHA = 0.14;

const MESSAGE_BY_STATUS: Record<MotionSensorStatus, string> = {
  idle: '',
  unsupported: 'Tilt unavailable — drag to tilt',
  granted: '3D Motion On',
  denied: 'Motion access declined — drag to tilt',
  disabled: '3D motion paused — drag to tilt',
};

type DeviceOrientationPermissionResult = 'granted' | 'denied' | 'default';

interface DeviceOrientationEventConstructorWithPermission {
  requestPermission?: () => Promise<DeviceOrientationPermissionResult>;
}

export interface UseDeviceOrientationOptions {
  targetRef: MutableRefObject<ParallaxVector>;
  enabled?: boolean;
  /** Automatically enable gyroscope tilt on mount (immediately on Android/non-iOS). */
  autoStart?: boolean;
  /** On iOS Safari where requestPermission requires a gesture, unlock once on the user's first tap. */
  unlockOnFirstGesture?: boolean;
  onActivity?: () => void;
}

export interface UseDeviceOrientationResult {
  status: MotionSensorStatus;
  isSupported: boolean;
  needsPermissionPrompt: boolean;
  enableMotion: () => Promise<void>;
  disableMotion: () => void;
  recalibrate: () => void;
  message: string;
}

// Module-level shared permission lock keyed by DeviceOrientationEvent constructor
// so sibling ParallaxScene instances on the same page prompt iOS Safari at most once.
let lastCtorRef: unknown = null;
let sharedPermissionPromise: Promise<DeviceOrientationPermissionResult> | null = null;
let sharedPermissionResult: DeviceOrientationPermissionResult | null = null;

function syncSharedPermissionCache(ctor: unknown) {
  if (lastCtorRef !== ctor) {
    lastCtorRef = ctor;
    sharedPermissionPromise = null;
    sharedPermissionResult = null;
  }
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function isDeviceOrientationSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'DeviceOrientationEvent' in window &&
    Boolean(window.DeviceOrientationEvent)
  );
}

function hasRequestPermissionApi(): boolean {
  if (!isDeviceOrientationSupported()) return false;
  const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPermission;
  return typeof ctor.requestPermission === 'function';
}

function readDeniedFromSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(MOTION_DENIED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function persistDeniedInSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(MOTION_DENIED_STORAGE_KEY, '1');
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

function getInitialStatus(): MotionSensorStatus {
  if (!isDeviceOrientationSupported()) return 'unsupported';
  if (readDeniedFromSession()) return 'denied';
  return 'idle';
}

/**
 * Gyroscope parallax hook for mobile browsers.
 * - On Android / non-iOS browsers (no `requestPermission`), auto-attaches on mount
 *   when `enabled && autoStart` is true (zero switch-on button required).
 * - On iOS Safari (`requestPermission` present), never calls `requestPermission()` on mount.
 *   When `unlockOnFirstGesture` is true, requests permission silently on the user's first
 *   ordinary tap anywhere on the page via a shared lock across sibling scenes.
 * - Persists denial in `sessionStorage` (`hosteliq:3d-motion-denied`) to avoid re-prompting.
 * - Calibrates baseline on the first valid `{ beta, gamma }` sample, clamps relative
 *   deltas to `±20°`, applies low-pass smoothing (`alpha = 0.14`), and writes normalized
 *   `[-1, 1]` directly into `targetRef.current` with zero React state updates per event.
 */
export function useDeviceOrientation({
  targetRef,
  enabled = true,
  autoStart = true,
  unlockOnFirstGesture = false,
  onActivity,
}: UseDeviceOrientationOptions): UseDeviceOrientationResult {
  const isSupported = useMemo(() => isDeviceOrientationSupported(), []);
  const needsPermissionPrompt = useMemo(() => hasRequestPermissionApi(), []);

  const [status, setStatus] = useState<MotionSensorStatus>(getInitialStatus);

  const isMountedRef = useRef(true);
  const listenerAttachedRef = useRef(false);
  const userDisabledRef = useRef(false);
  const baselineRef = useRef<{ beta: number; gamma: number } | null>(null);
  const smoothedRef = useRef<ParallaxVector>({ x: 0, y: 0 });
  const targetRefStable = useRef(targetRef);
  const onActivityRef = useRef(onActivity);
  const enabledRef = useRef(enabled);

  targetRefStable.current = targetRef;
  onActivityRef.current = onActivity;
  enabledRef.current = enabled;

  const handleOrientation = useCallback((event: DeviceOrientationEvent) => {
    if (!enabledRef.current) return;
    const { beta, gamma } = event;
    if (
      typeof beta !== 'number' ||
      typeof gamma !== 'number' ||
      !Number.isFinite(beta) ||
      !Number.isFinite(gamma)
    ) {
      return;
    }

    if (baselineRef.current === null) {
      baselineRef.current = { beta, gamma };
      return;
    }

    const deltaGamma = clamp(
      gamma - baselineRef.current.gamma,
      -MAX_RELATIVE_TILT_DEG,
      MAX_RELATIVE_TILT_DEG
    );
    const deltaBeta = clamp(
      beta - baselineRef.current.beta,
      -MAX_RELATIVE_TILT_DEG,
      MAX_RELATIVE_TILT_DEG
    );

    const rawX = deltaGamma / MAX_RELATIVE_TILT_DEG;
    const rawY = deltaBeta / MAX_RELATIVE_TILT_DEG;

    smoothedRef.current.x += SMOOTHING_ALPHA * (rawX - smoothedRef.current.x);
    smoothedRef.current.y += SMOOTHING_ALPHA * (rawY - smoothedRef.current.y);

    const target = targetRefStable.current.current;
    target.x = clamp(smoothedRef.current.x, -1, 1);
    target.y = clamp(smoothedRef.current.y, -1, 1);
    onActivityRef.current?.();
  }, []);

  const detachListener = useCallback(() => {
    if (listenerAttachedRef.current && typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', handleOrientation);
      listenerAttachedRef.current = false;
    }
  }, [handleOrientation]);

  const attachListener = useCallback(() => {
    if (!listenerAttachedRef.current && typeof window !== 'undefined') {
      baselineRef.current = null;
      smoothedRef.current.x = 0;
      smoothedRef.current.y = 0;
      window.addEventListener('deviceorientation', handleOrientation, { passive: true });
      listenerAttachedRef.current = true;
    }
  }, [handleOrientation]);

  const resetValues = useCallback(() => {
    baselineRef.current = null;
    smoothedRef.current.x = 0;
    smoothedRef.current.y = 0;
    const target = targetRefStable.current.current;
    target.x = 0;
    target.y = 0;
    onActivityRef.current?.();
  }, []);

  const enableMotion = useCallback(async () => {
    if (!enabledRef.current) return;
    userDisabledRef.current = false;

    if (!isDeviceOrientationSupported()) {
      detachListener();
      setStatus('unsupported');
      return;
    }

    if (readDeniedFromSession()) {
      detachListener();
      setStatus('denied');
      return;
    }

    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPermission;
    syncSharedPermissionCache(ctor);

    if (typeof ctor.requestPermission === 'function') {
      if (sharedPermissionResult === 'granted') {
        attachListener();
        setStatus('granted');
        return;
      }
      if (sharedPermissionResult === 'denied') {
        detachListener();
        setStatus('denied');
        return;
      }

      try {
        if (!sharedPermissionPromise) {
          sharedPermissionPromise = ctor.requestPermission();
        }
        const result = await sharedPermissionPromise;
        sharedPermissionResult = result;
        if (!isMountedRef.current || !enabledRef.current || userDisabledRef.current) return;

        if (result === 'granted') {
          attachListener();
          setStatus('granted');
        } else {
          detachListener();
          persistDeniedInSession();
          setStatus('denied');
        }
      } catch {
        sharedPermissionResult = 'denied';
        sharedPermissionPromise = null;
        if (!isMountedRef.current) return;
        detachListener();
        persistDeniedInSession();
        setStatus('denied');
      }
      return;
    }

    attachListener();
    setStatus('granted');
  }, [attachListener, detachListener]);

  const disableMotion = useCallback(() => {
    userDisabledRef.current = true;
    detachListener();
    resetValues();
    setStatus((prev) => {
      if (prev === 'unsupported' || prev === 'denied') return prev;
      return 'disabled';
    });
  }, [detachListener, resetValues]);

  const recalibrate = useCallback(() => {
    resetValues();
  }, [resetValues]);

  // Auto-start immediately on Android/non-iOS browsers (no switch-on button required),
  // and optionally unlock iOS Safari silently on the user's first ordinary tap.
  useEffect(() => {
    if (!enabled || !autoStart || userDisabledRef.current) return;
    if (!isDeviceOrientationSupported()) {
      setStatus('unsupported');
      return;
    }
    if (readDeniedFromSession()) {
      setStatus('denied');
      return;
    }

    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventConstructorWithPermission;
    syncSharedPermissionCache(ctor);

    if (typeof ctor.requestPermission !== 'function') {
      attachListener();
      setStatus('granted');
      return;
    }

    if (sharedPermissionResult === 'granted') {
      attachListener();
      setStatus('granted');
      return;
    }

    if (!unlockOnFirstGesture || sharedPermissionResult === 'denied') {
      return;
    }

    const cleanupGestureListeners = () => {
      window.removeEventListener('touchend', handleFirstGesture);
      window.removeEventListener('click', handleFirstGesture);
    };

    const handleFirstGesture = () => {
      cleanupGestureListeners();
      void enableMotion();
    };

    window.addEventListener('touchend', handleFirstGesture, { passive: true, once: true });
    window.addEventListener('click', handleFirstGesture, { passive: true, once: true });

    return () => {
      cleanupGestureListeners();
    };
  }, [attachListener, autoStart, enableMotion, enabled, unlockOnFirstGesture]);

  useEffect(() => {
    if (!enabled && listenerAttachedRef.current) {
      detachListener();
      resetValues();
      setStatus((prev) => (prev === 'granted' ? 'disabled' : prev));
    }
  }, [detachListener, enabled, resetValues]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      detachListener();
    };
  }, [detachListener]);

  const message = MESSAGE_BY_STATUS[status];

  return {
    status,
    isSupported,
    needsPermissionPrompt,
    enableMotion,
    disableMotion,
    recalibrate,
    message,
  };
}
