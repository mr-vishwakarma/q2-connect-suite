/**
 * Compatibility re-export for the canonical Feature Usage Tracker singleton.
 */
export {
  featureUsageTracker,
  trackFeatureOpen,
  trackFeatureClick,
  trackFeatureAction,
  flushFeatureUsage,
  resetFeatureUsageTracker,
} from '../services/analytics/featureUsageTracker';
export type { FeatureUsageEventType, QueuedFeatureEvent } from '../services/analytics/featureUsageTracker';
