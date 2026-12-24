import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { resolveFeatureByRoute } from '@/constants/featureRegistry';
import { trackFeatureOpen } from '@/services/analytics/featureUsageTracker';
import {
  featureUsageService,
  FeatureUsageQuery,
  FeatureUsageSummary,
} from '@/services/api/featureUsage.service';

/**
 * Automatically tracks authenticated feature_open route visits using
 * canonical route prefixes and per-session deduplication.
 */
export function useFeatureUsageTracker(enabled = true): void {
  const location = useLocation();

  useEffect(() => {
    if (!enabled) return;
    const matched = resolveFeatureByRoute(location.pathname);
    if (!matched) return;
    void trackFeatureOpen(matched.key, location.pathname);
  }, [enabled, location.pathname]);
}

export interface UseFeatureUsageSummaryOptions {
  mode: 'tenant' | 'super-admin';
  enabled?: boolean;
}

export function useFeatureUsageSummary(
  query: FeatureUsageQuery,
  { mode, enabled = true }: UseFeatureUsageSummaryOptions
) {
  const customReady = query.preset !== 'custom' || Boolean(query.from && query.to);

  return useQuery<FeatureUsageSummary>({
    queryKey: ['feature-usage-summary', mode, query],
    enabled: enabled && customReady,
    staleTime: 30_000,
    queryFn: ({ signal }) =>
      mode === 'super-admin'
        ? featureUsageService.getSuperAdminSummary(query, signal)
        : featureUsageService.getTenantSummary(query, signal),
  });
}
