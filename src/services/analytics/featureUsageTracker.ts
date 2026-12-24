import { api } from '../../lib/api';
import { isValidFeatureKey } from '../../constants/featureRegistry';

export type FeatureUsageEventType = 'feature_open' | 'feature_click' | 'feature_action';

export interface QueuedFeatureEvent {
  featureKey: string;
  eventType: FeatureUsageEventType;
  actionName?: string;
  routePath?: string;
  sessionId: string;
  dedupeKey?: string;
}

const SESSION_STORAGE_KEY = 'hosteliq:fu:sid';
const BATCH_SIZE = 10;
const FLUSH_INTERVAL_MS = 10_000;
const MAX_QUEUE_SIZE = 100;
const MAX_DEDUPE_CACHE = 500;
const OBJECT_ID_RE = /[a-f0-9]{24}/gi;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function sanitizeRoutePath(rawPath?: string): string | undefined {
  if (!rawPath || typeof rawPath !== 'string') return undefined;
  const stripped = rawPath.split('?')[0].split('#')[0].trim();
  if (!stripped) return undefined;
  return stripped.replace(EMAIL_RE, ':email').replace(OBJECT_ID_RE, ':id').slice(0, 200);
}

function sanitizeActionName(rawAction?: string): string | undefined {
  if (!rawAction || typeof rawAction !== 'string') return undefined;
  const cleaned = rawAction.trim().toLowerCase().replace(/[^a-z0-9_.:-]/g, '_').slice(0, 80);
  return cleaned || undefined;
}

function createRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateSessionId(): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (existing && existing.length <= 128) {
        return existing;
      }
      const next = createRandomId();
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, next);
      return next;
    }
  } catch {
    // Ignore storage access errors in private mode or headless runtimes
  }
  return createRandomId();
}

class FeatureUsageTracker {
  private queue: QueuedFeatureEvent[] = [];
  private seenOpens = new Set<string>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private isFlushing = false;
  private sessionId: string | null = null;
  private listenersAttached = false;

  private ensureSessionId(): string {
    if (!this.sessionId) {
      this.sessionId = getOrCreateSessionId();
    }
    return this.sessionId;
  }

  private attachLifecycleListeners(): void {
    if (this.listenersAttached || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.listenersAttached = true;

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void this.flush();
      }
    });

    window.addEventListener('pagehide', () => {
      void this.flush();
    });
  }

  private scheduleFlush(): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flush();
    }, FLUSH_INTERVAL_MS);
  }

  private clearTimer(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private recordDedupeOpen(key: string): boolean {
    if (this.seenOpens.has(key)) return false;
    if (this.seenOpens.size >= MAX_DEDUPE_CACHE) {
      const oldest = this.seenOpens.values().next().value;
      if (oldest !== undefined) {
        this.seenOpens.delete(oldest);
      }
    }
    this.seenOpens.add(key);
    return true;
  }

  private enqueue(event: QueuedFeatureEvent, flushNow = false): Promise<void> {
    this.attachLifecycleListeners();

    if (this.queue.length >= MAX_QUEUE_SIZE) {
      this.queue.shift();
    }
    this.queue.push(event);

    if (flushNow || this.queue.length >= BATCH_SIZE) {
      this.clearTimer();
      return this.flush();
    }

    this.scheduleFlush();
    return Promise.resolve();
  }

  async trackFeatureOpen(featureKey: string, routePath?: string): Promise<void> {
    try {
      const key = String(featureKey || '').trim().toLowerCase();
      if (!isValidFeatureKey(key)) return;

      const sessionId = this.ensureSessionId();
      const cleanPath =
        sanitizeRoutePath(
          routePath ?? (typeof window !== 'undefined' ? window.location.pathname : undefined)
        ) || '/';
      const dedupeKey = `open:${key}:${sessionId}:${cleanPath}`;

      if (!this.recordDedupeOpen(dedupeKey)) {
        return;
      }

      await this.enqueue(
        {
          featureKey: key,
          eventType: 'feature_open',
          routePath: cleanPath,
          sessionId,
          dedupeKey,
        },
        true
      );
    } catch {
      // Fail-silent by design: telemetry must never disrupt navigation or rendering
    }
  }

  trackFeatureClick(featureKey: string, actionName?: string, routePath?: string): void {
    try {
      const key = String(featureKey || '').trim().toLowerCase();
      if (!isValidFeatureKey(key)) return;

      const sessionId = this.ensureSessionId();
      const cleanPath = sanitizeRoutePath(
        routePath ?? (typeof window !== 'undefined' ? window.location.pathname : undefined)
      );

      void this.enqueue({
        featureKey: key,
        eventType: 'feature_click',
        actionName: sanitizeActionName(actionName),
        routePath: cleanPath,
        sessionId,
      });
    } catch {
      // Fail-silent
    }
  }

  trackFeatureAction(featureKey: string, actionName?: string, routePath?: string): void {
    try {
      const key = String(featureKey || '').trim().toLowerCase();
      if (!isValidFeatureKey(key)) return;

      const sessionId = this.ensureSessionId();
      const cleanPath = sanitizeRoutePath(
        routePath ?? (typeof window !== 'undefined' ? window.location.pathname : undefined)
      );

      void this.enqueue({
        featureKey: key,
        eventType: 'feature_action',
        actionName: sanitizeActionName(actionName),
        routePath: cleanPath,
        sessionId,
      });
    } catch {
      // Fail-silent
    }
  }

  async flush(): Promise<void> {
    if (this.isFlushing || this.queue.length === 0) return;

    this.clearTimer();
    const batch = this.queue.splice(0, BATCH_SIZE);
    this.isFlushing = true;

    try {
      await api.post('/feature-usage/events', { events: batch });
    } catch {
      // Intentionally swallow network/server errors without throwing or retrying loops
    } finally {
      this.isFlushing = false;
      if (this.queue.length >= BATCH_SIZE) {
        void this.flush();
      } else if (this.queue.length > 0) {
        this.scheduleFlush();
      }
    }
  }

  reset(): void {
    this.clearTimer();
    this.queue = [];
    this.seenOpens.clear();
    this.isFlushing = false;
    this.sessionId = null;
  }
}

export const featureUsageTracker = new FeatureUsageTracker();

export const trackFeatureOpen = (featureKey: string, routePath?: string): Promise<void> =>
  featureUsageTracker.trackFeatureOpen(featureKey, routePath);

export const trackFeatureClick = (
  featureKey: string,
  actionName?: string,
  routePath?: string
): void => featureUsageTracker.trackFeatureClick(featureKey, actionName, routePath);

export const trackFeatureAction = (
  featureKey: string,
  actionName?: string,
  routePath?: string
): void => featureUsageTracker.trackFeatureAction(featureKey, actionName, routePath);

export const flushFeatureUsage = (): Promise<void> => featureUsageTracker.flush();

export const resetFeatureUsageTracker = (): void => featureUsageTracker.reset();
