import { HostelType } from './common.types';
import type { CollectionStage, ProfileCompletionStatus } from '@/services/api/registrationForm.service';

export interface Student {
  id: string;
  user_id: string;
  name: string;
  username: string;
  phone?: string | null;
  parent_phone?: string | null;
  email?: string | null;
  room_no: string | null;
  floor?: string | null;
  hostel?: HostelType | null;
  fees: number | null;
  security_deposit?: number | null;
  start_date: string | null;
  valid_date: string | null;
  address?: string | null;
  dob?: string | null;
  profile_photo?: string | null;
  student_code?: string | null;
  studentCode?: string | null;
  isActive?: boolean;
  registrationFormId?: string | null;
  registrationFormVersion?: number | null;
  registrationBranchId?: string | null;
  courseDetails?: {
    courseId?: string;
    courseName?: string;
    category?: string;
    isOther?: boolean;
    customCourseName?: string;
    displayValue?: string;
  } | null;
  profileCompletionStatus?: ProfileCompletionStatus;
  profileCompletionPercentage?: number;
  profileCompletionRequired?: boolean;
  profileCompletionStartedAt?: string | null;
  profileCompletionSubmittedAt?: string | null;
  profileCompletionUpdatedAt?: string | null;
  customFields?: Record<string, unknown>;
  profileCustomFields?: Record<string, unknown>;
  customFieldSnapshots?: Array<{
    fieldId: string;
    label: string;
    type: string;
    sectionId?: string;
    sectionTitle?: string;
    collectionStage?: CollectionStage;
    value: unknown;
    confidential?: boolean;
  }>;
  customFieldFiles?: Array<{
    fieldId: string;
    fileId: string;
    url: string;
    name: string;
    mimeType?: string;
    size?: number;
    collectionStage?: CollectionStage;
    uploadedAt?: string;
  }>;
}

export interface StudentApiRecord {
  _id: string;
  id?: string;
  userId?: string | { _id: string; name?: string; email?: string; username?: string } | null;
  name: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  parentPhone?: string | null;
  roomNo?: string | null;
  floor?: string | null;
  hostel?: HostelType | null;
  fees?: number | null;
  securityDeposit?: number | null;
  startDate?: string | null;
  validDate?: string | null;
  address?: string | null;
  dob?: string | null;
  profilePhoto?: string | null;
  studentCode?: string | null;
  isActive?: boolean;
  registrationStatus?: string;
  registrationFormId?: string | null;
  registrationFormVersion?: number | null;
  registrationBranchId?: string | null;
  courseDetails?: Student['courseDetails'];
  profileCompletionStatus?: ProfileCompletionStatus;
  profileCompletionPercentage?: number;
  profileCompletionRequired?: boolean;
  profileCompletionStartedAt?: string | null;
  profileCompletionSubmittedAt?: string | null;
  profileCompletionUpdatedAt?: string | null;
  customFields?: Record<string, unknown>;
  profileCustomFields?: Record<string, unknown>;
  customFieldSnapshots?: Student['customFieldSnapshots'];
  customFieldFiles?: Student['customFieldFiles'];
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
  hostel: HostelType;
  roomNo?: string;
  floor?: string;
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
    name: string;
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
