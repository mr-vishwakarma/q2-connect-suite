import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, renderHook, cleanup } from '@testing-library/react';
import {
  ParallaxScene,
  ParallaxLayer,
  useDeviceOrientation,
} from '@/components/ParallaxScene';

const CSS_PATH = path.resolve(
  process.cwd(),
  'src/components/ParallaxScene/parallaxScene.css'
);

const DENIED_STORAGE_KEY = 'hosteliq:3d-motion-denied';

interface MockOrientationInit {
  alpha?: number | null;
  beta?: number | null;
  gamma?: number | null;
}

const originalDeviceOrientationDescriptor = Object.getOwnPropertyDescriptor(
  window,
  'DeviceOrientationEvent'
);
const originalHiddenDescriptor = Object.getOwnPropertyDescriptor(
  document,
  'hidden'
);
const originalMatchMedia = window.matchMedia;
const originalIntersectionObserver = window.IntersectionObserver;

function setMatchMedia({ reducedMotion = false } = {}) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion: reduce') ? reducedMotion : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function setDocumentHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
}

function installIntersectingObserver() {
  class ActiveIntersectionObserver implements IntersectionObserver {
    readonly root: Element | Document | null = null;
    readonly rootMargin = '0px';
    readonly thresholds: ReadonlyArray<number> = [0];
    private callback: IntersectionObserverCallback;

    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
    }

    observe = (target: Element) => {
      this.callback(
        [
          {
            isIntersecting: true,
            intersectionRatio: 1,
            target,
            boundingClientRect: target.getBoundingClientRect(),
            intersectionRect: target.getBoundingClientRect(),
            rootBounds: null,
            time: 0,
          } as IntersectionObserverEntry,
        ],
        this
      );
    };

    unobserve = vi.fn();
    disconnect = vi.fn();
    takeRecords = () => [];
  }

  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value: ActiveIntersectionObserver,
  });
}

function installDeviceOrientationMock(
  requestPermission?: () => Promise<'granted' | 'denied'>
) {
  class MockDeviceOrientationEvent extends Event {
    alpha: number | null;
    beta: number | null;
    gamma: number | null;

    constructor(type: string, init: MockOrientationInit = {}) {
      super(type);
      this.alpha = init.alpha ?? null;
      this.beta = init.beta ?? null;
      this.gamma = init.gamma ?? null;
    }

    static requestPermission?: () => Promise<'granted' | 'denied'>;
  }

  if (requestPermission) {
    MockDeviceOrientationEvent.requestPermission = requestPermission;
  }

  Object.defineProperty(window, 'DeviceOrientationEvent', {
    configurable: true,
    writable: true,
    value: MockDeviceOrientationEvent,
  });

  return MockDeviceOrientationEvent;
}

function removeDeviceOrientationMock() {
  Object.defineProperty(window, 'DeviceOrientationEvent', {
    configurable: true,
    writable: true,
    value: undefined,
  });
  delete (window as unknown as Record<string, unknown>).DeviceOrientationEvent;
}

function dispatchDeviceOrientation(init: MockOrientationInit) {
  const event = new Event('deviceorientation');
  Object.defineProperties(event, {
    alpha: { value: init.alpha ?? null, enumerable: true },
    beta: { value: init.beta ?? null, enumerable: true },
    gamma: { value: init.gamma ?? null, enumerable: true },
  });
  window.dispatchEvent(event);
}

function dispatchPointer(
  target: Element,
  type: 'pointermove' | 'pointerleave',
  { clientX = 0, clientY = 0, pointerType = 'mouse' } = {}
) {
  const event = new Event(type, { bubbles: type === 'pointermove', cancelable: false });
  Object.defineProperties(event, {
    clientX: { value: clientX, enumerable: true },
    clientY: { value: clientY, enumerable: true },
    pointerType: { value: pointerType, enumerable: true },
    pointerId: { value: 1, enumerable: true },
    isPrimary: { value: true, enumerable: true },
  });
  target.dispatchEvent(event);
}

function dispatchTouch(
  target: Element,
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
  points: Array<{ clientX: number; clientY: number }>
): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const touchList = points.map((p, idx) => ({
    identifier: idx,
    target,
    clientX: p.clientX,
    clientY: p.clientY,
    pageX: p.clientX,
    pageY: p.clientY,
    screenX: p.clientX,
    screenY: p.clientY,
  }));
  Object.defineProperties(event, {
    touches: { value: type === 'touchend' || type === 'touchcancel' ? [] : touchList },
    changedTouches: { value: touchList },
    targetTouches: { value: type === 'touchend' || type === 'touchcancel' ? [] : touchList },
  });
  target.dispatchEvent(event);
  return event;
}

function parseTranslate3d(transform: string): { x: number; y: number; z: number } {
  const match = transform.match(
    /translate3d\(\s*(-?[\d.eE+-]+)(?:px)?\s*,\s*(-?[\d.eE+-]+)(?:px)?\s*,\s*(-?[\d.eE+-]+)(?:px)?\s*\)/
  );
  if (!match) {
    return { x: 0, y: 0, z: 0 };
  }
  return {
    x: Number.parseFloat(match[1]),
    y: Number.parseFloat(match[2]),
    z: Number.parseFloat(match[3]),
  };
}

function createStageRect(): DOMRect {
  return {
    left: 0,
    top: 0,
    right: 400,
    bottom: 300,
    width: 400,
    height: 300,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  };
}

describe('Spatial Parallax Engine (ParallaxScene / ParallaxLayer / useDeviceOrientation)', () => {
  let nextRafId = 1;
  let rafNow = 0;
  let rafCallbacks: Map<number, FrameRequestCallback>;
  let requestAnimationFrameMock: ReturnType<typeof vi.fn>;
  let cancelAnimationFrameMock: ReturnType<typeof vi.fn>;

  function flushRafFrames(count: number, stepMs = 16.67) {
    for (let i = 0; i < count; i += 1) {
      const pending = Array.from(rafCallbacks.entries());
      rafCallbacks.clear();
      rafNow += stepMs;
      for (const [, cb] of pending) {
        cb(rafNow);
      }
    }
  }

  beforeEach(() => {
    sessionStorage.clear();
    nextRafId = 1;
    rafNow = 0;
    rafCallbacks = new Map();

    requestAnimationFrameMock = vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    cancelAnimationFrameMock = vi.fn((id: number) => {
      rafCallbacks.delete(id);
    });

    vi.stubGlobal('requestAnimationFrame', requestAnimationFrameMock);
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrameMock);

    setMatchMedia({ reducedMotion: false });
    setDocumentHidden(false);
    installIntersectingObserver();

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      createStageRect
    );
  });

  afterEach(() => {
    cleanup();

    if (originalDeviceOrientationDescriptor) {
      Object.defineProperty(
        window,
        'DeviceOrientationEvent',
        originalDeviceOrientationDescriptor
      );
    } else {
      delete (window as unknown as Record<string, unknown>).DeviceOrientationEvent;
    }

    if (originalHiddenDescriptor) {
      Object.defineProperty(document, 'hidden', originalHiddenDescriptor);
    }

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });

    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      writable: true,
      value: originalIntersectionObserver,
    });

    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders all nested layer content cleanly without interaction or sensor permission', () => {
    removeDeviceOrientationMock();

    const { container } = render(
      <ParallaxScene ariaLabel="Hosteliq spatial preview">
        <ParallaxLayer depth={0.2} maxMove={10}>
          <span>Rear ambient plane</span>
        </ParallaxLayer>
        <ParallaxLayer depth={0.6} maxMove={18}>
          <span>Live dashboard panel</span>
        </ParallaxLayer>
        <ParallaxLayer depth={1.0} maxMove={24} maxRotate={4}>
          <span>Floating emblem badge</span>
        </ParallaxLayer>
      </ParallaxScene>
    );

    expect(screen.getByText('Rear ambient plane')).toBeVisible();
    expect(screen.getByText('Live dashboard panel')).toBeVisible();
    expect(screen.getByText('Floating emblem badge')).toBeVisible();
    expect(container.querySelector('.ps-stage')).toBeInTheDocument();
    expect(container.querySelectorAll('.ps-layer')).toHaveLength(3);
    // By default no visible switch-on toggle button is rendered
    expect(screen.queryByTestId('parallax-motion-toggle')).not.toBeInTheDocument();
  });

  it('auto-attaches deviceorientation on mount for non-iOS browsers without any button and detaches on unmount', () => {
    // Non-iOS DeviceOrientationEvent has no requestPermission() method
    installDeviceOrientationMock();
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const { unmount } = render(
      <ParallaxScene>
        <ParallaxLayer depth={0.6}>
          <span>Auto tilt active</span>
        </ParallaxLayer>
      </ParallaxScene>
    );

    expect(screen.queryByTestId('parallax-motion-toggle')).not.toBeInTheDocument();
    const handler = addSpy.mock.calls.find(([type]) => type === 'deviceorientation')?.[1];
    expect(handler).toBeDefined();

    unmount();
    expect(
      removeSpy.mock.calls.some(
        ([type, removed]) => type === 'deviceorientation' && removed === handler
      )
    ).toBe(true);
  });

  it('unlocks iOS requestPermission silently once on first gesture across sibling scenes when no toggle button is shown', async () => {
    const requestPermission = vi.fn().mockResolvedValue('granted' as const);
    installDeviceOrientationMock(requestPermission);

    render(
      <>
        <ParallaxScene>
          <ParallaxLayer depth={0.4}>
            <span>Scene A</span>
          </ParallaxLayer>
        </ParallaxScene>
        <ParallaxScene>
          <ParallaxLayer depth={0.8}>
            <span>Scene B</span>
          </ParallaxLayer>
        </ParallaxScene>
      </>
    );

    // Must not call requestPermission on mount (iOS WebKit restriction)
    expect(requestPermission).not.toHaveBeenCalled();

    // First natural tap anywhere on the page unlocks once across BOTH sibling scenes
    await act(async () => {
      window.dispatchEvent(new Event('click'));
    });

    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it('runs a single rAF loop on pointermove, scales translate3d proportionally by depth, honors invert, and resets on pointerleave', () => {
    const { container } = render(
      <ParallaxScene>
        <ParallaxLayer depth={0.25} maxMove={20}>
          <div data-testid="layer-back">Back</div>
        </ParallaxLayer>
        <ParallaxLayer depth={1.0} maxMove={20} maxRotate={4}>
          <div data-testid="layer-front">Front</div>
        </ParallaxLayer>
        <ParallaxLayer depth={0.8} maxMove={20} invert>
          <div data-testid="layer-invert">Invert</div>
        </ParallaxLayer>
      </ParallaxScene>
    );

    const stage = container.querySelector('.ps-stage') as HTMLElement;
    const layers = container.querySelectorAll<HTMLElement>('.ps-layer');
    expect(stage).toBeInTheDocument();
    expect(layers).toHaveLength(3);

    act(() => {
      dispatchPointer(stage, 'pointermove', { clientX: 400, clientY: 270 });
    });

    // Only one central rAF loop should be queued across all layers.
    expect(rafCallbacks.size).toBe(1);

    // Subsequent pointer updates reuse the active loop instead of spawning another.
    act(() => {
      dispatchPointer(stage, 'pointermove', { clientX: 390, clientY: 260 });
    });
    expect(rafCallbacks.size).toBe(1);

    act(() => {
      flushRafFrames(8);
    });

    const backMove = parseTranslate3d(layers[0].style.transform);
    const frontMove = parseTranslate3d(layers[1].style.transform);
    const invertMove = parseTranslate3d(layers[2].style.transform);

    expect(layers[0].style.transform).toContain('translate3d(');
    expect(layers[1].style.transform).toContain('translate3d(');
    expect(Math.abs(frontMove.x)).toBeGreaterThan(Math.abs(backMove.x));
    expect(Math.abs(frontMove.y)).toBeGreaterThan(Math.abs(backMove.y));
    expect(Math.sign(invertMove.x)).toBe(-Math.sign(frontMove.x));
    expect(Math.sign(invertMove.y)).toBe(-Math.sign(frontMove.y));

    const peakFrontX = Math.abs(frontMove.x);
    const peakFrontY = Math.abs(frontMove.y);

    // Reset target toward neutral (0, 0) on pointerleave.
    act(() => {
      dispatchPointer(stage, 'pointerleave');
      if (stage.parentElement && stage.parentElement !== container) {
        dispatchPointer(stage.parentElement, 'pointerleave');
      }
    });

    act(() => {
      flushRafFrames(60);
    });

    const settledFront = parseTranslate3d(layers[1].style.transform);
    expect(Math.abs(settledFront.x)).toBeLessThan(peakFrontX);
    expect(Math.abs(settledFront.y)).toBeLessThan(peakFrontY);
    expect(Math.abs(settledFront.x)).toBeLessThan(0.25);
    expect(Math.abs(settledFront.y)).toBeLessThan(0.25);
  });

  it('cancels active requestAnimationFrame and detaches window listeners on unmount', () => {
    const addWindowListenerSpy = vi.spyOn(window, 'addEventListener');
    const removeWindowListenerSpy = vi.spyOn(window, 'removeEventListener');
    const addDocListenerSpy = vi.spyOn(document, 'addEventListener');
    const removeDocListenerSpy = vi.spyOn(document, 'removeEventListener');

    const { container, unmount } = render(
      <ParallaxScene>
        <ParallaxLayer depth={0.5} maxMove={16}>
          <span>Layer</span>
        </ParallaxLayer>
      </ParallaxScene>
    );

    const stage = container.querySelector('.ps-stage') as HTMLElement;
    act(() => {
      dispatchPointer(stage, 'pointermove', { clientX: 380, clientY: 150 });
    });

    const pendingIds = Array.from(rafCallbacks.keys());
    expect(pendingIds).toHaveLength(1);

    const windowListenerTypes = new Set(
      addWindowListenerSpy.mock.calls.map(([type]) => type)
    );
    const docListenerTypes = new Set(
      addDocListenerSpy.mock.calls.map(([type]) => type)
    );

    unmount();

    expect(cancelAnimationFrameMock).toHaveBeenCalledWith(pendingIds[0]);
    expect(rafCallbacks.size).toBe(0);

    for (const type of windowListenerTypes) {
      expect(
        removeWindowListenerSpy.mock.calls.some(([removedType]) => removedType === type)
      ).toBe(true);
    }
    for (const type of docListenerTypes) {
      expect(
        removeDocListenerSpy.mock.calls.some(([removedType]) => removedType === type)
      ).toBe(true);
    }
  });

  describe('DeviceOrientationEvent permission flow and calibration', () => {
    it('never calls requestPermission on mount and only calls it inside the Enable 3D Motion click handler', async () => {
      const requestPermission = vi.fn().mockResolvedValue('granted' as const);
      installDeviceOrientationMock(requestPermission);

      render(
        <ParallaxScene showMotionControl>
          <ParallaxLayer depth={0.6}>
            <span>Card</span>
          </ParallaxLayer>
        </ParallaxScene>
      );

      expect(requestPermission).not.toHaveBeenCalled();

      const toggle = screen.getByTestId('parallax-motion-toggle');
      expect(toggle).toHaveTextContent(/Enable 3D Motion/i);

      await act(async () => {
        fireEvent.click(toggle);
      });

      expect(requestPermission).toHaveBeenCalledTimes(1);
      expect(toggle).toHaveTextContent(/3D Motion On/i);
    });

    it('when granted, attaches deviceorientation listener, updates toggle to 3D Motion On, and removes listener on disable and unmount', async () => {
      const requestPermission = vi.fn().mockResolvedValue('granted' as const);
      installDeviceOrientationMock(requestPermission);

      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');

      const { unmount } = render(
        <ParallaxScene showMotionControl>
          <ParallaxLayer depth={0.6}>
            <span>Card</span>
          </ParallaxLayer>
        </ParallaxScene>
      );

      const toggle = screen.getByTestId('parallax-motion-toggle');
      await act(async () => {
        fireEvent.click(toggle);
      });

      expect(toggle).toHaveTextContent('3D Motion On');
      const attachedHandler = addSpy.mock.calls.find(
        ([type]) => type === 'deviceorientation'
      )?.[1];
      expect(attachedHandler).toBeDefined();

      // Clicking while active disables motion and removes the listener.
      await act(async () => {
        fireEvent.click(toggle);
      });

      expect(
        removeSpy.mock.calls.some(
          ([type, handler]) => type === 'deviceorientation' && handler === attachedHandler
        )
      ).toBe(true);
      expect(toggle).toHaveTextContent(/Enable 3D Motion/i);

      // Re-enable and verify unmount also detaches the listener.
      removeSpy.mockClear();
      addSpy.mockClear();
      await act(async () => {
        fireEvent.click(toggle);
      });
      const reattachedHandler = addSpy.mock.calls.find(
        ([type]) => type === 'deviceorientation'
      )?.[1];
      expect(reattachedHandler).toBeDefined();

      unmount();

      expect(
        removeSpy.mock.calls.some(
          ([type, handler]) =>
            type === 'deviceorientation' && handler === reattachedHandler
        )
      ).toBe(true);
    });

    it('records baseline, ignores null/NaN events, clamps deltas to ±20°, and supports recalibrate', async () => {
      const requestPermission = vi.fn().mockResolvedValue('granted' as const);
      installDeviceOrientationMock(requestPermission);

      const runWithAngles = async (angles: MockOrientationInit[]) => {
        const targetRef = { current: { x: 0, y: 0 } };
        const onActivity = vi.fn();
        const hook = renderHook(() =>
          useDeviceOrientation({ targetRef, enabled: true, onActivity })
        );

        await act(async () => {
          await hook.result.current.enableMotion();
        });

        expect(hook.result.current.status).toBe('granted');

        act(() => {
          for (const sample of angles) {
            dispatchDeviceOrientation(sample);
          }
        });

        const snapshot = { ...targetRef.current };
        hook.unmount();
        return { snapshot, onActivity };
      };

      // Baseline event sets reference point to (0, 0); null/NaN readings are ignored.
      const baselineRun = await runWithAngles([
        { beta: 45, gamma: 10 },
        { beta: null, gamma: null },
        { beta: Number.NaN, gamma: 25 },
        { beta: 50, gamma: Number.NaN },
      ]);
      expect(baselineRun.snapshot).toEqual({ x: 0, y: 0 });

      // Extreme +90° delta must clamp to the exact same output as +20°.
      const exactClampRun = await runWithAngles([
        { beta: 40, gamma: 5 },
        { beta: 60, gamma: 25 },
      ]);
      const overClampRun = await runWithAngles([
        { beta: 40, gamma: 5 },
        { beta: 130, gamma: 95 },
      ]);

      expect(Math.abs(exactClampRun.snapshot.x)).toBeGreaterThan(0);
      expect(Math.abs(exactClampRun.snapshot.y)).toBeGreaterThan(0);
      expect(Math.abs(exactClampRun.snapshot.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(exactClampRun.snapshot.y)).toBeLessThanOrEqual(1);
      expect(overClampRun.snapshot.x).toBeCloseTo(exactClampRun.snapshot.x, 5);
      expect(overClampRun.snapshot.y).toBeCloseTo(exactClampRun.snapshot.y, 5);
      expect(exactClampRun.onActivity).toHaveBeenCalled();

      // Verify recalibrate() resets baseline to the next valid orientation reading.
      const recalTargetRef = { current: { x: 0, y: 0 } };
      const recalHook = renderHook(() =>
        useDeviceOrientation({
          targetRef: recalTargetRef,
          enabled: true,
          onActivity: vi.fn(),
        })
      );
      await act(async () => {
        await recalHook.result.current.enableMotion();
      });

      act(() => {
        dispatchDeviceOrientation({ beta: 0, gamma: 0 });
        dispatchDeviceOrientation({ beta: -20, gamma: -20 });
      });
      const beforeRecalX = recalTargetRef.current.x;
      const beforeRecalY = recalTargetRef.current.y;
      expect(beforeRecalX).not.toBe(0);
      expect(beforeRecalY).not.toBe(0);

      act(() => {
        recalHook.result.current.recalibrate();
        // New baseline recorded at (-20, -20); returning to (0, 0) is now a +20° delta.
        dispatchDeviceOrientation({ beta: -20, gamma: -20 });
        dispatchDeviceOrientation({ beta: 0, gamma: 0 });
      });
      expect(Math.sign(recalTargetRef.current.x)).toBe(-Math.sign(beforeRecalX));
      expect(Math.sign(recalTargetRef.current.y)).toBe(-Math.sign(beforeRecalY));
      recalHook.unmount();
    });

    it('when denied, shows non-blocking drag-to-tilt message, stores sessionStorage flag, and never re-prompts in the same session', async () => {
      const requestPermission = vi.fn().mockResolvedValue('denied' as const);
      installDeviceOrientationMock(requestPermission);

      const firstRender = render(
        <ParallaxScene showMotionControl>
          <ParallaxLayer depth={0.5}>
            <span>Content stays visible</span>
          </ParallaxLayer>
        </ParallaxScene>
      );

      const toggle = screen.getByTestId('parallax-motion-toggle');
      await act(async () => {
        fireEvent.click(toggle);
      });

      expect(requestPermission).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(DENIED_STORAGE_KEY)).toBeTruthy();
      expect(screen.getByText(/drag to tilt/i)).toBeInTheDocument();
      expect(screen.getByText('Content stays visible')).toBeVisible();

      // Clicking again in the same render must not re-prompt.
      if (!toggle.hasAttribute('disabled')) {
        await act(async () => {
          fireEvent.click(toggle);
        });
      }
      expect(requestPermission).toHaveBeenCalledTimes(1);

      firstRender.unmount();

      // Remounting in the same session must respect sessionStorage and avoid re-prompting.
      render(
        <ParallaxScene showMotionControl>
          <ParallaxLayer depth={0.5}>
            <span>Reloaded content</span>
          </ParallaxLayer>
        </ParallaxScene>
      );
      const remountToggle = screen.queryByTestId('parallax-motion-toggle');
      if (remountToggle && !remountToggle.hasAttribute('disabled')) {
        await act(async () => {
          fireEvent.click(remountToggle);
        });
      }
      expect(requestPermission).toHaveBeenCalledTimes(1);
    });

    it('degrades gracefully without throwing when DeviceOrientationEvent is missing/unsupported', async () => {
      removeDeviceOrientationMock();

      const { result } = renderHook(() =>
        useDeviceOrientation({
          targetRef: { current: { x: 0, y: 0 } },
          enabled: true,
          onActivity: vi.fn(),
        })
      );

      await act(async () => {
        await result.current.enableMotion();
      });

      expect(result.current.status).toBe('unsupported');

      expect(() =>
        render(
          <ParallaxScene>
            <ParallaxLayer depth={0.4}>
              <span>Graceful fallback</span>
            </ParallaxLayer>
          </ParallaxScene>
        )
      ).not.toThrow();

      expect(screen.getByText('Graceful fallback')).toBeVisible();
    });
  });

  it('preserves touch-action: pan-y on .ps-stage and handles touch-drag without blocking vertical page scroll', () => {
    const cssSource = fs.readFileSync(CSS_PATH, 'utf8');
    expect(cssSource).toMatch(/\.ps-stage\s*\{[^}]*touch-action\s*:\s*pan-y/s);

    const { container } = render(
      <ParallaxScene>
        <ParallaxLayer depth={0.7} maxMove={20}>
          <span>Touch layer</span>
        </ParallaxLayer>
      </ParallaxScene>
    );

    const stage = container.querySelector('.ps-stage') as HTMLElement;
    expect(stage).toHaveClass('ps-stage');

    let moveEvent: Event | null = null;
    act(() => {
      dispatchTouch(stage, 'touchstart', [{ clientX: 200, clientY: 150 }]);
      moveEvent = dispatchTouch(stage, 'touchmove', [{ clientX: 280, clientY: 152 }]);
    });

    expect(moveEvent?.defaultPrevented).toBe(false);

    act(() => {
      flushRafFrames(6);
    });

    const layer = container.querySelector('.ps-layer') as HTMLElement;
    expect(parseTranslate3d(layer.style.transform).x).not.toBe(0);

    act(() => {
      dispatchTouch(stage, 'touchend', [{ clientX: 280, clientY: 152 }]);
      flushRafFrames(60);
    });

    expect(Math.abs(parseTranslate3d(layer.style.transform).x)).toBeLessThan(0.25);
  });

  it('disables rAF loops and motion permission requests when prefers-reduced-motion: reduce is active while keeping content visible', async () => {
    setMatchMedia({ reducedMotion: true });
    const requestPermission = vi.fn().mockResolvedValue('granted' as const);
    installDeviceOrientationMock(requestPermission);

    const { container } = render(
      <ParallaxScene>
        <ParallaxLayer depth={0.5} maxMove={20}>
          <span>Accessible content</span>
        </ParallaxLayer>
      </ParallaxScene>
    );

    const stage = container.querySelector('.ps-stage') as HTMLElement;
    const layer = container.querySelector('.ps-layer') as HTMLElement;

    expect(screen.getByText('Accessible content')).toBeVisible();

    act(() => {
      dispatchPointer(stage, 'pointermove', { clientX: 400, clientY: 300 });
      dispatchTouch(stage, 'touchstart', [{ clientX: 100, clientY: 100 }]);
      dispatchTouch(stage, 'touchmove', [{ clientX: 250, clientY: 100 }]);
    });

    expect(requestAnimationFrameMock).not.toHaveBeenCalled();
    expect(layer.style.transform).not.toMatch(/translate3d\((?!0(?:px)?,\s*0(?:px)?,\s*0)/);

    const toggle = screen.queryByTestId('parallax-motion-toggle');
    if (toggle && !toggle.hasAttribute('disabled')) {
      await act(async () => {
        fireEvent.click(toggle);
      });
    }
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('pauses rAF safely when document becomes hidden via visibilitychange', () => {
    const { container } = render(
      <ParallaxScene>
        <ParallaxLayer depth={0.8} maxMove={20}>
          <span>Pausable layer</span>
        </ParallaxLayer>
      </ParallaxScene>
    );

    const stage = container.querySelector('.ps-stage') as HTMLElement;
    act(() => {
      dispatchPointer(stage, 'pointermove', { clientX: 390, clientY: 180 });
    });

    expect(rafCallbacks.size).toBe(1);

    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // If the engine cancels synchronously or bails on the next tick, no loop remains active.
    if (rafCallbacks.size > 0) {
      act(() => {
        flushRafFrames(1);
      });
    }

    expect(rafCallbacks.size).toBe(0);

    // Pointer activity while hidden must not spin up a background rAF loop.
    act(() => {
      dispatchPointer(stage, 'pointermove', { clientX: 10, clientY: 20 });
      flushRafFrames(1);
    });
    expect(rafCallbacks.size).toBe(0);
  });
});
