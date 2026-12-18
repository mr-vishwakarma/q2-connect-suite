import { api } from '@/lib/api';

export type CollectionStage = 'REGISTRATION' | 'PROFILE_COMPLETION';
export type ProfileCompletionStatus = 'NOT_REQUIRED' | 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'NEEDS_UPDATE';
export type PublishRolloutPolicy = 'NEW_AND_INCOMPLETE' | 'ALL_APPLICABLE';

export type RegistrationFieldType =
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'email'
  | 'phone'
  | 'date'
  | 'url'
  | 'dropdown'
  | 'multi_select'
  | 'checkbox'
  | 'yes_no'
  | 'course'
  | 'file_single'
  | 'file_multiple';

export interface FieldOption {
  optionId: string;
  label: string;
  value: string;
  order: number;
  archived?: boolean;
}

export interface FieldValidation {
  minLength?: number | null;
  maxLength?: number | null;
  pattern?: 'none' | 'alphanumeric' | 'alpha' | 'numeric_text';
  min?: number | null;
  max?: number | null;
  numberKind?: 'decimal' | 'integer';
  defaultCountryCode?: string;
  allowedCountryCodes?: string[];
  minDate?: string | null;
  maxDate?: string | null;
  allowedMimeTypes?: string[];
  maxFileSizeMb?: number;
  maxFiles?: number;
}

export interface RegistrationSection {
  sectionId: string;
  title: string;
  description?: string;
  collectionStage?: CollectionStage;
  order: number;
  enabled: boolean;
  archived?: boolean;
  isSystem?: boolean;
  isTemplate?: boolean;
}

export interface RegistrationField {
  fieldId: string;
  sectionId: string;
  label: string;
  type: RegistrationFieldType;
  collectionStage?: CollectionStage;
  isSystem?: boolean;
  locked?: boolean;
  systemKey?: string | null;
  placeholder?: string;
  helpText?: string;
  required?: boolean;
  defaultValue?: unknown;
  order: number;
  enabled: boolean;
  archived?: boolean;
  hasResponses?: boolean;
  options?: FieldOption[];
  validation?: FieldValidation;
  uiVariant?: 'default' | 'radio' | 'dropdown';
  sensitivityLevel?: 'standard' | 'confidential';
}

export interface RegistrationFormSettings {
  formDescription?: string;
  allowBranchOverrides?: boolean;
  requireGuardianInfo?: boolean;
  showFeeSectionAtRegistration?: boolean;
  legacyStudentMigrationNote?: string;
  enableProfileCompletion?: boolean;
  requireProfileCompletion?: boolean;
  allowSaveAndContinueLater?: boolean;
  showProfileCompletionReminder?: boolean;
}

export interface RegistrationFormDoc {
  _id: string;
  organizationId: string;
  hostelId?: string | null;
  scope: 'ORGANIZATION' | 'BRANCH';
  formName: string;
  version: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  sections: RegistrationSection[];
  fields: RegistrationField[];
  settings?: RegistrationFormSettings;
  changeSummary?: string;
  updatedBy?: { _id?: string; name?: string; email?: string } | string | null;
  publishedBy?: { _id?: string; name?: string; email?: string } | string | null;
  publishedAt?: string | null;
  updatedAt?: string;
  createdAt?: string;
}

export interface RegistrationEntitlement {
  canUseBuilder: boolean;
  maxCustomFields: number;
  maxCustomSections: number;
  allowAdvancedValidation: boolean;
  allowBranchOverrides: boolean;
  allowMultiFileUpload: boolean;
  planName: string;
  planCode: string;
  subscriptionStatus?: string;
}

export interface FieldLibraryDefinition {
  type: RegistrationFieldType;
  label: string;
  category: 'basic' | 'selection' | 'file';
  description: string;
  requiresAdvancedValidation?: boolean;
  requiresMultiFileEntitlement?: boolean;
}

export interface StandardSectionTemplate {
  sectionId: string;
  title: string;
  description: string;
  collectionStage?: CollectionStage;
  isSystem?: boolean;
  suggestedFields?: Array<{
    fieldId: string;
    label: string;
    type: RegistrationFieldType;
    collectionStage?: CollectionStage;
    placeholder?: string;
    helpText?: string;
    required?: boolean;
    options?: FieldOption[];
    validation?: FieldValidation;
  }>;
}

export interface FormMetadataResponse {
  fieldLibrary: FieldLibraryDefinition[];
  standardSectionTemplates: StandardSectionTemplate[];
  protectedSystemFields: Array<{
    fieldId: string;
    sectionId: string;
    label: string;
    type: RegistrationFieldType;
    isSystem: boolean;
    locked: boolean;
    systemKey: string;
    required?: boolean;
  }>;
  systemSections: RegistrationSection[];
  allowedUploadMimes: string[];
  entitlement: RegistrationEntitlement;
}

export interface EffectiveFormResponse {
  form: RegistrationFormDoc;
  source: 'ORGANIZATION_DEFAULT' | 'BRANCH_OVERRIDE';
  branchOverridden: boolean;
  entitlement: RegistrationEntitlement;
}

export interface BuilderWorkspaceResponse {
  scope: 'ORGANIZATION' | 'BRANCH';
  branch: { _id: string; name: string; code: string } | null;
  draftForm: RegistrationFormDoc | null;
  publishedForm: RegistrationFormDoc | null;
  inheritedOrgForm: RegistrationFormDoc | null;
  versions: Array<{
    _id: string;
    formName: string;
    version: number;
    status: string;
    changeSummary?: string;
    publishedAt?: string;
    publishedBy?: { _id?: string; name?: string; email?: string } | null;
    updatedAt?: string;
  }>;
  entitlement: RegistrationEntitlement;
  usage: {
    customSectionsCount: number;
    customFieldsCount: number;
  };
  legacyVersionBreakdown: Array<{
    version: string;
    versionNumber: number;
    studentCount: number;
  }>;
  auditHistory: Array<{
    _id: string;
    action: string;
    entityType: string;
    description?: string;
    actorEmail?: string;
    actorRole?: string;
    timestamp?: string;
    createdAt?: string;
  }>;
}

export type CustomizationRequestCategory =
  | 'conditional_logic'
  | 'new_field_type'
  | 'workflow_change'
  | 'external_integration'
  | 'sensitive_data'
  | 'advanced_processing'
  | 'architecture_change';

export type CustomizationRequestStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'need_more_info'
  | 'approved'
  | 'rejected'
  | 'implemented'
  | 'closed';

export type CustomizationRequestPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface SensitiveDataDetails {
  businessPurpose?: string;
  dataCollected?: string;
  authorizedAccessRoles?: string[];
  necessityReason?: string;
  retentionPeriodDays?: number | null;
  legalBasisOrConsentRequired?: boolean;
  consentTextSummary?: string;
  securityPrivacyReviewed?: boolean;
  privacyReviewedBy?: string | null;
  privacyReviewedAt?: string | null;
}

export interface CustomizationRequestDoc {
  _id: string;
  requestCode: string;
  organizationId: string | { _id: string; name: string; slug?: string; contactEmail?: string };
  hostelId?: { _id: string; name: string; code?: string } | string | null;
  registrationFormId?: string | null;
  requestedBy?: { _id: string; name?: string; email?: string; role?: string } | string;
  title: string;
  category: CustomizationRequestCategory;
  description: string;
  businessJustification: string;
  priority: CustomizationRequestPriority;
  status: CustomizationRequestStatus;
  sensitiveDataDetails?: SensitiveDataDetails;
  assignedReviewerId?: { _id: string; name?: string; email?: string } | string | null;
  internalNotes?: Array<{
    _id?: string;
    note: string;
    authorId?: { _id?: string; name?: string; email?: string } | string;
    authorName?: string;
    createdAt: string;
  }>;
  reviewHistory: Array<{
    action: string;
    fromStatus?: string | null;
    toStatus: string;
    comment?: string;
    actorName?: string;
    actorRole?: string;
    timestamp: string;
  }>;
  implementationTaskRef?: {
    taskId?: string | null;
    summary?: string;
    targetRelease?: string;
    createdAt?: string | null;
    markedImplementedAt?: string | null;
  };
  adminFollowUpResponse?: string;
  rejectionReason?: string;
  submittedAt?: string | null;
  decidedAt?: string | null;
  implementedAt?: string | null;
  closedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveDraftPayload {
  hostelId?: string | null;
  formName: string;
  sections: RegistrationSection[];
  fields: RegistrationField[];
  settings?: RegistrationFormSettings;
  changeSummary?: string;
}

export interface CustomFileAttachment {
  fieldId: string;
  fileId: string;
  url: string;
  name: string;
  mimeType?: string;
  size?: number;
  collectionStage?: CollectionStage;
}

export interface ProfileCompletionMetrics {
  hasProfileFields: boolean;
  totalFields: number;
  requiredFields: number;
  totalRequiredCount: number;
  completedRequiredCount: number;
  remainingRequiredCount: number;
  missingRequiredFieldIds: string[];
  percentage: number;
}

export interface StudentProfileCompletionResponse {
  enabled: boolean;
  applicable: boolean;
  student: {
    _id: string;
    name: string;
    email: string;
    studentCode?: string;
    hostel?: string;
    roomNo?: string;
    course?: string;
    courseDetails?: {
      courseId?: string;
      courseName?: string;
      category?: string;
      isOther?: boolean;
      customCourseName?: string;
      displayValue?: string;
    } | null;
    profileCompletionStatus: ProfileCompletionStatus;
    profileCompletionPercentage: number;
    profileCompletionRequired: boolean;
    profileCompletionStartedAt?: string | null;
    profileCompletionSubmittedAt?: string | null;
    profileCompletionUpdatedAt?: string | null;
    profileCustomFields: Record<string, unknown>;
    customFieldFiles: CustomFileAttachment[];
  };
  form: {
    _id: string;
    version: number;
    formName: string;
    settings: RegistrationFormSettings;
  };
  sections: RegistrationSection[];
  fields: RegistrationField[];
  metrics: ProfileCompletionMetrics;
}

export const registrationFormService = {
  async getMetadata(): Promise<FormMetadataResponse> {
    const res = await api.get('/registration-forms/metadata');
    return res.data.data;
  },

  async getEffectiveForm(hostelId?: string | null): Promise<EffectiveFormResponse> {
    const res = await api.get('/registration-forms/effective', {
      params: hostelId ? { hostelId } : undefined,
    });
    return res.data.data;
  },

  async getWorkspace(hostelId?: string | null): Promise<BuilderWorkspaceResponse> {
    const res = await api.get('/registration-forms/workspace', {
      params: hostelId ? { hostelId } : undefined,
    });
    return res.data.data;
  },

  async saveDraft(payload: SaveDraftPayload): Promise<RegistrationFormDoc> {
    const res = await api.put('/registration-forms/draft', payload);
    return res.data.data;
  },

  async publishForm(
    payload: Partial<SaveDraftPayload> & {
      hostelId?: string | null;
      changeSummary?: string;
      rolloutPolicy?: PublishRolloutPolicy;
    }
  ): Promise<RegistrationFormDoc> {
    const res = await api.post('/registration-forms/publish', payload);
    return res.data.data;
  },

  async getStudentProfileCompletion(): Promise<StudentProfileCompletionResponse> {
    const res = await api.get('/students/profile-completion');
    return res.data.data;
  },

  async saveStudentProfileCompletionDraft(payload: {
    profileCustomFields: Record<string, unknown>;
    customFieldFiles: CustomFileAttachment[];
  }): Promise<{
    profileCompletionStatus: ProfileCompletionStatus;
    profileCompletionPercentage: number;
    profileCustomFields: Record<string, unknown>;
    customFieldFiles: CustomFileAttachment[];
    metrics: ProfileCompletionMetrics;
  }> {
    const res = await api.put('/students/profile-completion/draft', payload);
    return res.data.data;
  },

  async submitStudentProfileCompletion(payload: {
    profileCustomFields: Record<string, unknown>;
    customFieldFiles: CustomFileAttachment[];
  }): Promise<{
    profileCompletionStatus: ProfileCompletionStatus;
    profileCompletionPercentage: number;
    profileCompletionSubmittedAt?: string;
    profileCustomFields: Record<string, unknown>;
    customFieldFiles: CustomFileAttachment[];
  }> {
    const res = await api.post('/students/profile-completion/submit', payload);
    return res.data.data;
  },

  async resetBranchOverride(hostelId: string): Promise<{ success: boolean; message: string }> {
    const res = await api.post('/registration-forms/branch-override/reset', { hostelId });
    return res.data;
  },

  async getVersionById(versionId: string): Promise<RegistrationFormDoc> {
    const res = await api.get(`/registration-forms/versions/${versionId}`);
    return res.data.data;
  },

  async getSignedFileUrl(studentId: string, fileId: string): Promise<{ url: string; fileName?: string; mimeType?: string }> {
    const res = await api.get(`/registration-forms/signed-file/${studentId}/${fileId}`, {
      params: { format: 'json' },
    });
    return res.data;
  },

  // Level 2: Hostel Admin Customization Requests
  async listOrgCustomizationRequests(params?: { status?: string; page?: number; limit?: number }): Promise<{
    data: CustomizationRequestDoc[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const res = await api.get('/customization-requests', { params });
    return { data: res.data.data || [], pagination: res.data.pagination };
  },

  async createOrgCustomizationRequest(payload: {
    hostelId?: string | null;
    registrationFormId?: string | null;
    title: string;
    category: CustomizationRequestCategory;
    description: string;
    businessJustification: string;
    priority: CustomizationRequestPriority;
    sensitiveDataDetails?: SensitiveDataDetails;
    submitNow?: boolean;
  }): Promise<{ data: CustomizationRequestDoc; message: string }> {
    const res = await api.post('/customization-requests', payload);
    return { data: res.data.data, message: res.data.message };
  },

  async updateOrgCustomizationRequest(
    id: string,
    payload: {
      title?: string;
      description?: string;
      businessJustification?: string;
      priority?: CustomizationRequestPriority;
      sensitiveDataDetails?: SensitiveDataDetails;
      adminFollowUpResponse?: string;
      submitNow?: boolean;
    }
  ): Promise<{ data: CustomizationRequestDoc; message: string }> {
    const res = await api.put(`/customization-requests/${id}`, payload);
    return { data: res.data.data, message: res.data.message };
  },

  // Level 2: Super Admin Governance
  async listSuperAdminCustomizationRequests(params?: {
    status?: string;
    category?: string;
    priority?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    data: CustomizationRequestDoc[];
    summary: Record<string, number>;
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const res = await api.get('/super-admin/customization-requests', { params });
    return { data: res.data.data || [], summary: res.data.summary || {}, pagination: res.data.pagination };
  },

  async getSuperAdminCustomizationRequestDetail(id: string): Promise<CustomizationRequestDoc> {
    const res = await api.get(`/super-admin/customization-requests/${id}`);
    return res.data.data;
  },

  async reviewSuperAdminCustomizationRequest(
    id: string,
    payload: {
      status?: CustomizationRequestStatus;
      comment?: string;
      internalNote?: string;
      assignedReviewerId?: string | null;
      privacyReviewed?: boolean;
      targetRelease?: string;
      taskSummary?: string;
    }
  ): Promise<{ data: CustomizationRequestDoc; message: string }> {
    const res = await api.patch(`/super-admin/customization-requests/${id}/review`, payload);
    return { data: res.data.data, message: res.data.message };
  },
};
