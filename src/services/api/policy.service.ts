import { api } from '@/lib/api';

export interface PolicyStructuredSection {
  heading: string;
  subheading?: string;
  paragraphs: string[];
  numberedPoints?: string[];
  bulletPoints?: string[];
  clauses?: string[];
  pageNumber?: number;
}

export interface PolicyStructuredContent {
  title: string;
  category?: string;
  introduction?: string;
  summary?: string;
  importantNotices?: string[];
  effectiveDate?: string;
  sections: PolicyStructuredSection[];
}

export interface PolicyAssetReference {
  pageNumber: number;
  fileName?: string;
  mimeType?: string;
  endpointUrl: string;
}

export interface PolicyUncertainPassage {
  pageNumber: number;
  excerpt: string;
  reason: string;
}

export interface PolicyExtractionMetadata {
  provider?: 'GEMINI' | 'PDF_PARSE' | 'MANUAL' | 'NONE';
  model?: string;
  extractedAt?: string;
  durationMs?: number;
  status?: 'SUCCESS' | 'PARTIAL_WARNING' | 'FAILED' | 'NOT_APPLICABLE';
  uncertainPassages?: PolicyUncertainPassage[];
  warnings?: string[];
}

export interface PolicyVersionItem {
  id: string;
  _id?: string;
  versionId?: string;
  documentId: string;
  category: 'TERMS_AND_CONDITIONS' | 'RULES_AND_REGULATIONS' | 'HOSTEL_POLICIES';
  categoryLabel?: string;
  title: string;
  versionNumber: number;
  versionLabel: string;
  effectiveDate: string;
  status: 'DRAFT' | 'PROCESSING' | 'REVIEW_REQUIRED' | 'PUBLISHED' | 'SUPERSEDED' | 'ARCHIVED';
  sourceType?: 'IMAGE' | 'MANUAL_TEXT' | 'PDF';
  contentHash: string;
  structuredContent: PolicyStructuredContent;
  rawText?: string;
  originalAssetReferences?: PolicyAssetReference[];
  extractionMetadata?: PolicyExtractionMetadata;
  file?: {
    originalFileName?: string;
    fileSize?: number;
    mimeType?: string;
    fileUrl?: string;
    pageCount?: number;
    isScanned?: boolean;
    extractionStatus?: string;
    extractionNotes?: string;
  };
  isAccepted?: boolean;
  acceptedAt?: string | null;
  publishedAt?: string;
  updatedAt?: string;
  isImmutable?: boolean;
  isBranchOverride?: boolean;
}

export interface PolicyDocumentRecord {
  _id: string;
  id?: string;
  organizationId?: string;
  hostelId?: string | null;
  category: 'TERMS_AND_CONDITIONS' | 'RULES_AND_REGULATIONS' | 'HOSTEL_POLICIES';
  title: string;
  description?: string;
  status?: string;
  currentPublishedVersionId?: PolicyVersionItem | null;
  draftVersionId?: PolicyVersionItem | null;
}

export interface PolicyExtractionSummary {
  pageCount?: number;
  isScanned?: boolean;
  extractionStatus?: string;
  extractionNotes?: string;
  contentHash?: string;
  status?: string;
  warnings?: string[];
  uncertainPassages?: PolicyUncertainPassage[];
}

export interface PolicyReadiness {
  isReady: boolean;
  totalRequired: number;
  publishedCount: number;
  missingCategories: string[];
  categories: {
    category: string;
    title: string;
    isConfigured: boolean;
    version: {
      id: string;
      versionNumber: number;
      versionLabel: string;
      title: string;
      effectiveDate: string;
      publishedAt?: string;
      sourceType?: 'IMAGE' | 'MANUAL_TEXT' | 'PDF';
      isBranchOverride?: boolean;
    } | null;
  }[];
}

export interface PolicyCategorySettingsEntry {
  category: string;
  defaultTitle: string;
  description: string;
  document: PolicyDocumentRecord | null;
  orgDocument?: PolicyDocumentRecord | null;
  branchDocument?: PolicyDocumentRecord | null;
  isBranchOverride: boolean;
  acceptanceProgress?: {
    acceptedCount: number;
    totalStudents: number;
    percentage: number;
  };
}

export interface PolicySettingsResponse {
  readiness: PolicyReadiness;
  totalStudents?: number;
  categories: Record<string, PolicyCategorySettingsEntry>;
}

export interface StudentPolicyStatusResponse {
  hasStudentProfile: boolean;
  allAccepted: boolean;
  notReadyBypass?: boolean;
  readiness: PolicyReadiness;
  pendingCategories: string[];
  applicableVersions: PolicyVersionItem[];
}

export interface StudentAcceptanceHistoryItem {
  acceptanceId: string;
  versionId?: string;
  category: string;
  categoryTitle: string;
  versionNumber: number;
  versionLabel: string;
  acceptedAt: string;
  acceptedVia?: string;
  contentHash: string;
  documentTitle: string;
  effectiveDate?: string;
  publishedAt?: string;
  versionStatus?: string;
  sourceType?: 'IMAGE' | 'MANUAL_TEXT' | 'PDF';
  structuredContent?: PolicyStructuredContent;
  rawText?: string;
}

export const policyService = {
  getSettings: async (hostelId?: string): Promise<PolicySettingsResponse> => {
    const params = hostelId ? { hostelId } : {};
    const res = await api.get('/policies/settings', { params });
    return res.data.data;
  },

  uploadDraft: async (
    formData: FormData
  ): Promise<{ document: PolicyDocumentRecord; version: PolicyVersionItem; extraction: PolicyExtractionSummary }> => {
    const res = await api.post('/policies/upload-draft', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  uploadImagesDraft: async (
    formData: FormData,
    onProgress?: (percent: number) => void
  ): Promise<{ document: PolicyDocumentRecord; version: PolicyVersionItem; extraction: PolicyExtractionMetadata }> => {
    const res = await api.post('/policies/upload-images', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
        }
      },
    });
    return res.data.data;
  },

  reextractDraft: async (versionId: string, pageOrder?: string[]): Promise<PolicyVersionItem> => {
    const res = await api.post(`/policies/re-extract/${versionId}`, { pageOrder }, { timeout: 60000 });
    return res.data.data;
  },

  createManualDraft: async (payload: {
    category: string;
    title: string;
    versionLabel?: string;
    effectiveDate?: string;
    scope?: 'ORG' | 'BRANCH';
    hostelId?: string;
    structuredContent?: PolicyStructuredContent;
    rawText?: string;
  }): Promise<{ document: PolicyDocumentRecord; version: PolicyVersionItem }> => {
    const res = await api.post('/policies/manual-draft', payload);
    return res.data.data;
  },

  updateDraft: async (versionId: string, data: Partial<PolicyVersionItem>): Promise<PolicyVersionItem> => {
    const res = await api.put(`/policies/draft/${versionId}`, data);
    return res.data.data;
  },

  publishVersion: async (versionId: string): Promise<PolicyVersionItem> => {
    const res = await api.post(`/policies/publish/${versionId}`);
    return res.data.data;
  },

  getDocumentHistory: async (documentId: string): Promise<PolicyVersionItem[]> => {
    const res = await api.get(`/policies/history/${documentId}`);
    return res.data.data;
  },

  splitCombinedText: async (rawText: string): Promise<Record<string, string>> => {
    const res = await api.post('/policies/split-combined', { rawText });
    return res.data.data;
  },

  getSignedAssetUrl: async (endpointUrl: string): Promise<string> => {
    const cleanPath = endpointUrl.replace(/^\/api/, '');
    const res = await api.get(`${cleanPath}?format=json`);
    return res.data.url;
  },

  getApplicablePolicies: async (): Promise<StudentPolicyStatusResponse> => {
    const res = await api.get('/policies/applicable');
    return res.data.data;
  },

  getStudentStatus: async (): Promise<{
    allAccepted: boolean;
    pendingCategories: string[];
    readiness: PolicyReadiness;
  }> => {
    const res = await api.get('/policies/student-status');
    return res.data;
  },

  acceptPolicies: async (
    documentVersions: { versionId: string; contentHash: string }[],
    acceptedVia: 'FIRST_LOGIN_GATE' | 'WEB_PORTAL' = 'FIRST_LOGIN_GATE'
  ): Promise<{
    success: boolean;
    message?: string;
    data: { acceptedCount: number; status: StudentPolicyStatusResponse };
  }> => {
    const res = await api.post('/policies/accept', { documentVersions, acceptedVia });
    return res.data;
  },

  getStudentHistory: async (): Promise<StudentAcceptanceHistoryItem[]> => {
    const res = await api.get('/policies/history');
    return res.data.data;
  },

  viewPolicyVersion: async (versionId: string): Promise<PolicyVersionItem> => {
    const res = await api.get(`/policies/view/${versionId}`);
    return res.data.data;
  },
};
