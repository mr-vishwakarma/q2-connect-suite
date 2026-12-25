import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const lenisInstances: Array<{
  options: Record<string, unknown>;
  raf: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  scrollTo: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
}> = [];

vi.mock('lenis', () => {
  return {
    default: class MockLenis {
      options: Record<string, unknown>;
      raf = vi.fn();
      destroy = vi.fn();
      scrollTo = vi.fn();
      stop = vi.fn();
      start = vi.fn();
      constructor(options: Record<string, unknown>) {
        this.options = options;
        lenisInstances.push(this);
      }
    },
  };
});

import { SmoothScrollProvider } from '@/components/providers/SmoothScrollProvider';
import {
  shouldPreventLenisScroll,
  isPublicSmoothScrollPath,
  useSmoothScroll,
} from '@/lib/smoothScroll';

function setMatchMedia({ reducedMotion = false, coarsePointer = false } = {}) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => {
      const matches =
        query.includes('prefers-reduced-motion: reduce')
          ? reducedMotion
          : query.includes('pointer: coarse') || query.includes('hover: none')
            ? coarsePointer
            : false;
      return {
        matches,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    }),
  });
}

describe('Lenis SmoothScrollProvider Architecture & Safety', () => {
  beforeEach(() => {
    lenisInstances.length = 0;
    setMatchMedia({ reducedMotion: false, coarsePointer: false });
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 42));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('matches only public landing/marketing routes and excludes authenticated dashboards', () => {
    expect(isPublicSmoothScrollPath('/')).toBe(true);
    expect(isPublicSmoothScrollPath('/about')).toBe(true);
    expect(isPublicSmoothScrollPath('/hostels')).toBe(true);
    expect(isPublicSmoothScrollPath('/hostels/city/delhi')).toBe(true);
    expect(isPublicSmoothScrollPath('/hostel-management-system')).toBe(true);

    expect(isPublicSmoothScrollPath('/admin/dashboard')).toBe(false);
    expect(isPublicSmoothScrollPath('/student/complaints')).toBe(false);
    expect(isPublicSmoothScrollPath('/super-admin/organizations')).toBe(false);
    expect(isPublicSmoothScrollPath('/login')).toBe(false);
  });

  it('creates a single Lenis instance on desktop public routes with native-feel defaults and cleans up on unmount', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <SmoothScrollProvider>
          <div>Landing content</div>
        </SmoothScrollProvider>
      </MemoryRouter>
    );

    expect(lenisInstances).toHaveLength(1);
    const inst = lenisInstances[0];
    expect(inst.options.smoothWheel).toBe(true);
    expect(inst.options.syncTouch).toBe(false);
    expect(inst.options.duration).toBeGreaterThanOrEqual(0.7);
    expect(inst.options.duration).toBeLessThanOrEqual(1.2);
    expect(typeof inst.options.easing).toBe('function');
    expect(typeof inst.options.prevent).toBe('function');
    expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);

    unmount();
    expect(window.cancelAnimationFrame).toHaveBeenCalledWith(42);
    expect(inst.destroy).toHaveBeenCalledTimes(1);
  });

  it('does NOT initialize Lenis on authenticated dashboard routes', () => {
    render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <SmoothScrollProvider>
          <div>Admin dashboard</div>
        </SmoothScrollProvider>
      </MemoryRouter>
    );

    expect(lenisInstances).toHaveLength(0);
  });

  it('falls back to native scrolling when prefers-reduced-motion: reduce is active', () => {
    setMatchMedia({ reducedMotion: true, coarsePointer: false });

    render(
      <MemoryRouter initialEntries={['/']}>
        <SmoothScrollProvider>
          <div>Landing</div>
        </SmoothScrollProvider>
      </MemoryRouter>
    );

    expect(lenisInstances).toHaveLength(0);
  });

  it('preserves native touch scrolling on coarse-pointer mobile devices', () => {
    setMatchMedia({ reducedMotion: false, coarsePointer: true });

    render(
      <MemoryRouter initialEntries={['/']}>
        <SmoothScrollProvider>
          <div>Landing</div>
        </SmoothScrollProvider>
      </MemoryRouter>
    );

    expect(lenisInstances).toHaveLength(0);
  });

  it('excludes modals, dialogs, popovers, tables, textareas, and [data-lenis-prevent] elements', () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const dialogChild = document.createElement('p');
    dialog.appendChild(dialogChild);
    expect(shouldPreventLenisScroll(dialogChild)).toBe(true);

    const prevented = document.createElement('div');
    prevented.setAttribute('data-lenis-prevent', '');
    expect(shouldPreventLenisScroll(prevented)).toBe(true);

    const textarea = document.createElement('textarea');
    expect(shouldPreventLenisScroll(textarea)).toBe(true);

    const plainSection = document.createElement('section');
    expect(shouldPreventLenisScroll(plainSection)).toBe(false);
  });

  it('exposes scrollTo via useSmoothScroll delegating to Lenis when active', () => {
    let capturedScrollTo: ((target: string | number | HTMLElement, opts?: { offset?: number; immediate?: boolean }) => void) | null = null;
    function Probe() {
      const { scrollTo } = useSmoothScroll();
      capturedScrollTo = scrollTo;
      return null;
    }

    render(
      <MemoryRouter initialEntries={['/']}>
        <SmoothScrollProvider>
          <Probe />
        </SmoothScrollProvider>
      </MemoryRouter>
    );

    expect(lenisInstances).toHaveLength(1);
    act(() => {
      capturedScrollTo?.('#platform', { offset: -72 });
    });
    expect(lenisInstances[0].scrollTo).toHaveBeenCalledWith('#platform', expect.objectContaining({ offset: -72 }));
  });
});
