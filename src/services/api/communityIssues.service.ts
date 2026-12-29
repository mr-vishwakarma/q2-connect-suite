import { api } from '@/lib/api';

export type ComplaintCategory =
  | 'water'
  | 'electricity'
  | 'wifi'
  | 'maintenance'
  | 'mess'
  | 'washroom'
  | 'lift'
  | 'cleanliness'
  | 'security'
  | 'other';

export type ComplaintLifecycleStatus =
  | 'pending'
  | 'acknowledged'
  | 'in_progress'
  | 'resolved'
  | 'reopened'
  | 'rejected';

export type AffectedScope =
  | 'room'
  | 'floor'
  | 'wing'
  | 'common_area'
  | 'hostel_wide';

export const COMPLAINT_CATEGORY_OPTIONS: ReadonlyArray<{ value: ComplaintCategory; label: string }> = [
  { value: 'water', label: 'Water Supply' },
  { value: 'electricity', label: 'Electricity' },
  { value: 'wifi', label: 'Wi-Fi / Internet' },
  { value: 'washroom', label: 'Washroom' },
  { value: 'mess', label: 'Mess / Food' },
  { value: 'lift', label: 'Lift' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'cleanliness', label: 'Cleanliness' },
  { value: 'security', label: 'Security' },
  { value: 'other', label: 'Other' },
];

export const AFFECTED_SCOPE_OPTIONS: ReadonlyArray<{ value: AffectedScope; label: string; hint: string }> = [
  { value: 'room', label: 'My Room / Personal', hint: 'Individual complaint visible only to you & staff' },
  { value: 'floor', label: 'My Floor', hint: 'Shared issue affecting multiple rooms on one floor' },
  { value: 'wing', label: 'Wing / Block', hint: 'Affects a wing or block' },
  { value: 'common_area', label: 'Common Area', hint: 'Corridor, mess, washroom, lift, or lobby' },
  { value: 'hostel_wide', label: 'Whole Hostel', hint: 'Hostel-wide interruption or outage' },
];

export interface CommunityIssueTimelineStep {
  key: 'reported' | 'acknowledged' | 'in_progress' | 'resolved';
  title: string;
  status: 'completed' | 'active' | 'pending';
  description: string;
  timestamp: string | null;
}

export interface CommunityIssueStatusHistoryItem {
  _id?: string;
  previousStatus: string | null;
  newStatus: string;
  newStatusLabel: string;
  note: string;
  updatedByLabel: string;
  updatedAt: string;
}

export interface CommunityIssueAdminUpdate {
  _id?: string;
  message: string;
  authorLabel: string;
  createdAt: string;
}

export interface CommunityIssue {
  _id: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  status: ComplaintLifecycleStatus;
  statusLabel: string;
  affectedScope: AffectedScope;
  affectedLocation: string;
  affectedFloor: string;
  affectedFacility: string;
  reporterDisplayName: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  resolvedAt?: string | null;
  resolutionSummary?: string | null;
  reopenedAt?: string | null;
  reopenCount?: number;
  latestAdminUpdate?: string | null;
  affectedResidentCount: number;
  linkedReportCount?: number;
  hasConfirmed: boolean;
  isReporter: boolean;
  canWithdraw: boolean;
  matchScore?: number;
  matchReasons?: string[];
  statusHistory?: CommunityIssueStatusHistoryItem[];
  adminUpdates?: CommunityIssueAdminUpdate[];
  timeline?: CommunityIssueTimelineStep[];
}

export interface CommunityIssuesSummary {
  activeCount: number;
  openCount: number;
  inProgressCount: number;
  resolvedRecentCount: number;
  hostel: string | null;
  preview: CommunityIssue[];
}

export interface PaginatedCommunityIssues {
  success: boolean;
  data: CommunityIssue[];
  total: number;
  page: number;
  totalPages: number;
  limit: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export function getCategoryLabel(category?: string): string {
  const found = COMPLAINT_CATEGORY_OPTIONS.find((c) => c.value === category);
  return found ? found.label : 'General';
}

export function getStatusBadgeClasses(status?: string): string {
  switch (status) {
    case 'resolved':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'in_progress':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    case 'acknowledged':
      return 'bg-sky-500/15 text-sky-400 border-sky-500/30';
    case 'reopened':
      return 'bg-orange-500/15 text-orange-400 border-orange-500/30';
    case 'rejected':
      return 'bg-destructive/15 text-destructive border-destructive/30';
    default:
      return 'bg-primary/15 text-primary border-primary/30';
  }
}

export function getStatusLabel(status?: string): string {
  switch (status) {
    case 'pending': return 'Open';
    case 'acknowledged': return 'Acknowledged';
    case 'in_progress': return 'In Progress';
    case 'resolved': return 'Resolved';
    case 'reopened': return 'Reopened';
    case 'rejected': return 'Rejected';
    default: return 'Open';
  }
}

export const communityIssuesService = {
  async getSummary(params?: { hostel?: string }, signal?: AbortSignal): Promise<CommunityIssuesSummary> {
    const res = await api.get('/complaints/community/summary', { params, signal });
    return res.data?.data;
  },

  async list(
    params: {
      hostel?: string;
      status?: 'all' | 'open' | 'in_progress' | 'resolved';
      category?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
    signal?: AbortSignal
  ): Promise<PaginatedCommunityIssues> {
    const res = await api.get('/complaints/community', { params, signal });
    return res.data;
  },

  async getDetail(id: string, hostel?: string, signal?: AbortSignal): Promise<CommunityIssue> {
    const res = await api.get(`/complaints/community/${id}`, {
      params: hostel ? { hostel } : undefined,
      signal,
    });
    return res.data?.data;
  },

  async checkDuplicates(payload: {
    title: string;
    description: string;
    category: ComplaintCategory;
    affectedScope: AffectedScope;
    affectedLocation?: string;
    affectedFloor?: string;
    affectedFacility?: string;
    hostel?: string | null;
  }): Promise<{ isPotentialCommon: boolean; matches: CommunityIssue[] }> {
    const res = await api.post('/complaints/community/check-duplicates', payload);
    return res.data?.data || { isPotentialCommon: false, matches: [] };
  },

  async confirm(id: string, hostel?: string | null): Promise<{ data: CommunityIssue; alreadyConfirmed: boolean; message: string }> {
    const res = await api.post(`/complaints/community/${id}/confirm`, hostel ? { hostel } : {});
    return res.data;
  },

  async withdraw(id: string, hostel?: string | null): Promise<{ data: CommunityIssue; withdrawn: boolean; message: string }> {
    const res = await api.delete(`/complaints/community/${id}/confirm`, {
      params: hostel ? { hostel } : undefined,
    });
    return res.data;
  },

  // Staff actions (Admin & Warden)
  async publish(
    id: string,
    payload: {
      category?: ComplaintCategory;
      affectedScope?: AffectedScope;
      affectedLocation?: string;
      affectedFloor?: string;
      affectedFacility?: string;
      adminNote?: string;
    }
  ) {
    const res = await api.post(`/complaints/${id}/publish`, payload);
    return res.data;
  },

  async unpublish(id: string, note?: string) {
    const res = await api.post(`/complaints/${id}/unpublish`, note ? { note } : {});
    return res.data;
  },

  async linkDuplicate(id: string, canonicalComplaintId: string, note?: string) {
    const res = await api.post(`/complaints/${id}/link`, { canonicalComplaintId, note });
    return res.data;
  },

  async addAdminUpdate(id: string, message: string) {
    const res = await api.post(`/complaints/${id}/updates`, { message });
    return res.data;
  },

  async getLinkedReports(id: string) {
    const res = await api.get(`/complaints/${id}/linked-reports`);
    return res.data?.data;
  },
};
