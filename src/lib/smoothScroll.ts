import { createContext, useContext } from 'react';
import type Lenis from 'lenis';

export interface SmoothScrollToOptions {
  offset?: number;
  immediate?: boolean;
  duration?: number;
}

export interface SmoothScrollContextValue {
  lenis: Lenis | null;
  isActive: boolean;
  scrollTo: (target: string | number | HTMLElement, options?: SmoothScrollToOptions) => void;
}

const DEFAULT_FALLBACK_SCROLL_TO = (
  target: string | number | HTMLElement,
  options?: SmoothScrollToOptions
) => {
  if (typeof window === 'undefined') return;
  const behavior: ScrollBehavior = options?.immediate ? 'auto' : 'smooth';

  if (typeof target === 'number') {
    window.scrollTo({ top: target, behavior });
    return;
  }

  const el =
    typeof target === 'string'
      ? target.startsWith('#')
        ? document.getElementById(target.slice(1))
        : document.querySelector<HTMLElement>(target)
      : target;

  if (!el) return;

  const offset = options?.offset ?? 0;
  if (offset !== 0) {
    const top = el.getBoundingClientRect().top + window.scrollY + offset;
    window.scrollTo({ top: Math.max(0, top), behavior });
    return;
  }

  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior, block: 'start' });
  }
};

export const SmoothScrollContext = createContext<SmoothScrollContextValue>({
  lenis: null,
  isActive: false,
  scrollTo: DEFAULT_FALLBACK_SCROLL_TO,
});

export function useSmoothScroll() {
  return useContext(SmoothScrollContext);
}

/**
 * Only activate inertial smooth scrolling on public marketing/landing routes.
 * Authenticated portals (/admin, /student, /super-admin) and auth flows keep
 * 100% native browser scrolling for maximum responsiveness with dense tables/forms.
 */
export function isPublicSmoothScrollPath(pathname: string): boolean {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  if (
    normalized === '/' ||
    normalized === '/about' ||
    normalized === '/contact' ||
    normalized === '/our-team' ||
    normalized === '/connect' ||
    normalized === '/hostel-management-system'
  ) {
    return true;
  }
  return normalized === '/hostels' || normalized.startsWith('/hostels/');
}

const PREVENT_SELECTOR = [
  '[data-lenis-prevent]',
  '[data-lenis-prevent-wheel]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[data-radix-popper-content-wrapper]',
  '.cmdk-list',
  'textarea',
  'select',
  'table',
].join(',');

/**
 * Excludes modals, dropdowns, tables, textareas, explicit `[data-lenis-prevent]`
 * containers, and any nested scrollable panel from Lenis wheel hijacking.
 */
export function shouldPreventLenisScroll(node: Element | null | undefined): boolean {
  if (!node || typeof node.closest !== 'function') return false;
  if (node.closest(PREVENT_SELECTOR)) return true;

  let cur: Element | null = node;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (cur instanceof HTMLElement) {
      const style = window.getComputedStyle(cur);
      const overflowY = style.overflowY;
      const canScrollVertically =
        (overflowY === 'auto' || overflowY === 'scroll') &&
        cur.scrollHeight > cur.clientHeight + 1;
      if (canScrollVertically) return true;
    }
    cur = cur.parentElement;
  }

  return false;
}

/**
 * Smooth exponential ease-out tuned for natural, responsive wheel deceleration
 * without feeling sluggish or floaty.
 */
export function lenisEaseOutExpo(t: number): number {
  return Math.min(1, 1.001 - Math.pow(2, -10 * t));
}

export { DEFAULT_FALLBACK_SCROLL_TO };
