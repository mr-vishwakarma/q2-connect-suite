import { HostelType } from './common.types';
import type { CollectionStage, ProfileCompletionStatus } from '@/services/api/registrationForm.service';

export type StudentResidencyStatus = 'ACTIVE' | 'FORMER_RESIDENT' | 'SUSPENDED' | 'ALUMNI';

export interface StudentGuardian {
  name?: string | null;
  relationship?: string | null;
  phone?: string | null;
  alternatePhone?: string | null;
  email?: string | null;
  isEmergencyContact?: boolean;
}

export interface StudentCustomFieldSnapshot {
  fieldId: string;
  label: string;
  type: string;
  sectionId?: string;
  sectionTitle?: string;
  collectionStage?: CollectionStage;
  sensitivityLevel?: 'standard' | 'confidential';
  value?: unknown;
  confidential?: boolean;
}

export interface StudentCustomFieldFile {
  fieldId: string;
  fileId: string;
  url: string;
  fileName?: string;
  name?: string;
  mimeType?: string;
  size?: number;
  collectionStage?: CollectionStage;
  uploadedAt?: string;
}

export interface StudentCourseDetails {
  courseId?: string;
  courseName?: string;
  category?: string;
  isOther?: boolean;
  customCourseName?: string;
  displayValue?: string;
}

export interface Student {
  id: string;
  user_id: string;
  name: string;
  username: string;
  phone?: string | null;
  parent_phone?: string | null;
  guardian?: StudentGuardian | null;
  email?: string | null;
  room_no: string | null;
  floor?: string | null;
  hostel?: HostelType | null;
  hostelId?: string | null;
  fees: number | null;
  security_deposit?: number | null;
  start_date: string | null;
  valid_date: string | null;
  checkoutDate?: string | null;
  address?: string | null;
  dob?: string | null;
  profile_photo?: string | null;
  profilePhotoFileId?: string | null;
  student_code?: string | null;
  studentCode?: string | null;
  course?: string | null;
  yearSemester?: string | null;
  status?: StudentResidencyStatus;
  isActive?: boolean;
  isLegalHold?: boolean;
  welcomeEmailStatus?: 'pending' | 'sent' | 'failed';
  registrationFormId?: string | null;
  registrationFormVersion?: number | null;
  registrationBranchId?: string | null;
  courseDetails?: StudentCourseDetails | null;
  profileCompletionStatus?: ProfileCompletionStatus;
  profileCompletionPercentage?: number;
  profileCompletionRequired?: boolean;
  profileCompletionStartedAt?: string | null;
  profileCompletionSubmittedAt?: string | null;
  profileCompletionUpdatedAt?: string | null;
  customFields?: Record<string, unknown>;
  profileCustomFields?: Record<string, unknown>;
  customFieldSnapshots?: StudentCustomFieldSnapshot[];
  customFieldFiles?: StudentCustomFieldFile[];
}

export interface StudentApiRecord {
  _id: string;
  id?: string;
  userId?: string | {
    _id: string;
    name?: string;
    email?: string;
    username?: string;
    role?: string;
    isActive?: boolean;
    status?: string;
    registrationStatus?: string;
    mustChangePassword?: boolean;
  } | null;
  organizationId?: string | null;
  hostelId?: string | null;
  name: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  parentPhone?: string | null;
  guardian?: StudentGuardian | null;
  roomNo?: string | null;
  floor?: string | null;
  hostel?: HostelType | null;
  fees?: number | null;
  securityDeposit?: number | null;
  startDate?: string | null;
  validDate?: string | null;
  checkoutDate?: string | null;
  address?: string | null;
  dob?: string | null;
  profilePhoto?: string | null;
  profilePhotoFileId?: string | null;
  studentCode?: string | null;
  course?: string | null;
  yearSemester?: string | null;
  status?: StudentResidencyStatus;
  isActive?: boolean;
  isLegalHold?: boolean;
  welcomeEmailStatus?: 'pending' | 'sent' | 'failed';
  welcomeEmailSentAt?: string | null;
  registrationStatus?: string;
  registrationFormId?: string | null;
  registrationFormVersion?: number | null;
  registrationBranchId?: string | null;
  courseDetails?: StudentCourseDetails | null;
  profileCompletionStatus?: ProfileCompletionStatus;
  profileCompletionPercentage?: number;
  profileCompletionRequired?: boolean;
  profileCompletionStartedAt?: string | null;
  profileCompletionSubmittedAt?: string | null;
  profileCompletionUpdatedAt?: string | null;
  customFields?: Record<string, unknown>;
  profileCustomFields?: Record<string, unknown>;
  customFieldSnapshots?: StudentCustomFieldSnapshot[];
  customFieldFiles?: StudentCustomFieldFile[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StudentRegistrationPayload {
  name: string;
  username: string;
  email?: string;
  password?: string;
  phone?: string;
  parentPhone?: string;
  guardian?: StudentGuardian | null;
  hostel: HostelType;
  roomNo?: string;
  floor?: string;
  roomChangeReason?: string;
  course?: string;
  yearSemester?: string;
  courseDetails?: StudentCourseDetails | null;
  status?: StudentResidencyStatus;
  fees: number;
  startDate: string;
  validDate: string;
  address?: string;
  dob?: string;
  profilePhoto?: string;
  profilePhotoFileId?: string;
  studentCode?: string;
  securityDeposit?: number;
  paymentMode?: 'cash' | 'upi' | 'bank';
  notes?: string;
  registrationFormVersion?: number;
  customFields?: Record<string, unknown>;
  customFieldFiles?: Array<{
    fieldId: string;
    fileId: string;
    url: string;
    fileName?: string;
    name?: string;
    mimeType?: string;
    size?: number;
  }>;
}

export interface StudentAlert {
  id: string;
  name: string;
  username: string;
  phone?: string | null;
  parent_phone?: string | null;
  room_no: string | null;
  hostel?: string | null;
  fees: number | null;
  valid_date: string | null;
  days_remaining: number;
  is_expired: boolean;
  pending_amount: number;
}

export interface StudentAccountSummary {
  _id: string;
  name?: string;
  email?: string;
  username?: string;
  role?: string;
  status?: string;
  isActive?: boolean;
  authProvider?: 'local' | 'google' | 'both';
  registrationStatus?: string;
  mustChangePassword?: boolean;
  isEmailVerified?: boolean;
  isPhoneVerified?: boolean;
  lastLoginAt?: string | null;
  lastLoginMethod?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface StudentHostelInfo {
  _id: string;
  name: string;
  code: string;
  city?: string;
  state?: string;
  address?: string;
  genderType?: string;
  contactPhone?: string;
  contactEmail?: string;
  wardenName?: string;
  wardenPhone?: string;
  emergencyContact?: string;
  status?: string;
  settings?: {
    curfewTime?: string;
    securityDeposit?: number;
  };
}

export interface StudentRoomSummary {
  _id: string;
  roomNumber: string;
  hostel: string;
  capacity: number;
  occupiedCount: number;
  status: 'available' | 'full';
}

export interface StudentRoommateSummary {
  _id: string;
  name: string;
  username: string;
  studentCode?: string | null;
  phone?: string | null;
  course?: string | null;
  yearSemester?: string | null;
  profilePhoto?: string | null;
}

export interface StudentRoomHistoryItem {
  _id: string;
  fromHostel?: string | null;
  fromRoomNo?: string | null;
  toHostel?: string | null;
  toRoomNo?: string | null;
  changedBy?: string | null;
  changedByName?: string;
  reason?: string;
  changedAt: string;
}

export interface StudentDetailResponseData {
  student: StudentApiRecord;
  account: StudentAccountSummary | null;
  hostelInfo: StudentHostelInfo | null;
  room: StudentRoomSummary | null;
  roommates: StudentRoommateSummary[];
  roomHistory: StudentRoomHistoryItem[];
  policyAcceptedCount: number;
}

export interface StudentPolicyAcceptanceItem {
  _id: string;
  category: string;
  versionNumber: number;
  versionLabel?: string;
  acceptedContentHash: string;
  acceptedAt: string;
  actionType?: string;
  acceptedVia?: string;
  documentId?: {
    _id: string;
    title: string;
    category: string;
    isMandatory?: boolean;
    status?: string;
  } | null;
  versionId?: {
    _id: string;
    versionNumber: number;
    versionLabel?: string;
    title?: string;
    effectiveDate?: string;
    status?: string;
    contentHash?: string;
  } | null;
}

export interface StudentPublishedPolicyItem {
  _id: string;
  category: string;
  title: string;
  isMandatory?: boolean;
  hostelId?: string | null;
  updatedAt?: string;
  currentPublishedVersionId?: {
    _id: string;
    versionNumber: number;
    versionLabel?: string;
    title?: string;
    effectiveDate?: string;
  } | null;
}

export interface StudentPolicyAcceptancesData {
  acceptances: StudentPolicyAcceptanceItem[];
  publishedPolicies: StudentPublishedPolicyItem[];
}

export type StudentActivityType =
  | 'complaints'
  | 'suggestions'
  | 'leave'
  | 'attendance'
  | 'laundry'
  | 'audit';

export interface StudentActivityResponse<T = Record<string, unknown>> {
  success: boolean;
  type: StudentActivityType;
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
