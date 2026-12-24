import { api } from '@/lib/api';

export type FeatureUsagePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'this_week'
  | 'last_30_days'
  | 'this_month'
  | 'custom';

export type FeatureUsageGranularity = 'day' | 'week' | 'month';

export interface FeatureUsageQuery {
  preset?: FeatureUsagePreset;
  from?: string;
  to?: string;
  granularity?: FeatureUsageGranularity;
  hostelId?: string;
  featureKey?: string;
  organizationId?: string;
  timezone?: string;
  page?: number;
  limit?: number;
}

export interface FeatureUsageOverview {
  totalOpens: number;
  totalClicks: number;
  totalActions: number;
  totalEvents: number;
  uniqueUsers: number;
  uniqueSessions: number;
  activeFeatures: number;
  unusedEnabledFeatures: number;
  timezone: string;
  granularity: FeatureUsageGranularity;
  range: {
    preset: string;
    startDateKey: string;
    endDateKey: string;
    startUtc: string;
    endUtc: string;
  };
}

export interface FeatureUsageByFeatureItem {
  key: string;
  name: string;
  category: string;
  defaultEnabled: boolean;
  enabled: boolean;
  opens: number;
  clicks: number;
  actions: number;
  totalEvents: number;
  uniqueUsers: number;
  sharePct: number;
  status: 'active' | 'unused' | 'disabled';
}

export interface FeatureUsageTrendPoint {
  bucket: string;
  label: string;
  opens: number;
  clicks: number;
  actions: number;
  totalEvents: number;
}

export interface FeatureUsagePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface FeatureUsageHostelRow {
  organizationId: string | null;
  hostelId: string | null;
  hostelName: string;
  hostelCode: string | null;
  opens: number;
  clicks: number;
  actions: number;
  totalEvents: number;
  activeFeatures: number;
}

export interface FeatureUsageOrgRow {
  organizationId: string | null;
  organizationName: string;
  organizationSlug: string | null;
  status: string | null;
  opens: number;
  clicks: number;
  actions: number;
  totalEvents: number;
  activeFeatures: number;
}

export interface FeatureUsageSummary {
  overview: FeatureUsageOverview;
  byFeature: FeatureUsageByFeatureItem[];
  trend: FeatureUsageTrendPoint[];
  comparison: {
    mostUsed: FeatureUsageByFeatureItem[];
    leastUsed: FeatureUsageByFeatureItem[];
  };
  byHostel: {
    items: FeatureUsageHostelRow[];
    pagination: FeatureUsagePagination;
  };
  byOrganization?: {
    items: FeatureUsageOrgRow[];
    pagination: FeatureUsagePagination;
  };
}

function cleanParams(query: FeatureUsageQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  if (query.preset) params.preset = query.preset;
  if (query.preset === 'custom') {
    if (query.from) params.from = query.from;
    if (query.to) params.to = query.to;
  }
  if (query.granularity) params.granularity = query.granularity;
  if (query.hostelId) params.hostelId = query.hostelId;
  if (query.featureKey) params.featureKey = query.featureKey;
  if (query.organizationId) params.organizationId = query.organizationId;
  if (query.timezone) params.timezone = query.timezone;
  if (query.page) params.page = query.page;
  if (query.limit) params.limit = query.limit;
  return params;
}

export const featureUsageService = {
  async getTenantSummary(
    query: FeatureUsageQuery,
    signal?: AbortSignal
  ): Promise<FeatureUsageSummary> {
    const res = await api.get<{ success: boolean; data: FeatureUsageSummary }>(
      '/feature-usage/summary',
      { params: cleanParams(query), signal }
    );
    return res.data.data;
  },

  async getSuperAdminSummary(
    query: FeatureUsageQuery,
    signal?: AbortSignal
  ): Promise<FeatureUsageSummary> {
    const res = await api.get<{ success: boolean; data: FeatureUsageSummary }>(
      '/super-admin/feature-usage/summary',
      { params: cleanParams(query), signal }
    );
    return res.data.data;
  },

  async downloadFeatureUsageCsv(query: FeatureUsageQuery): Promise<Blob> {
    const res = await api.get('/super-admin/reports/feature_usage/export', {
      params: cleanParams(query),
      responseType: 'blob',
    });
    return res.data;
  },
};
