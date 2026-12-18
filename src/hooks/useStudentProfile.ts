import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import type { CollectionStage, ProfileCompletionStatus } from '@/services/api/registrationForm.service';

export interface StudentSelfRecord {
  _id: string;
  name: string;
  username: string;
  email?: string;
  phone?: string;
  parentPhone?: string;
  roomNo?: string;
  hostel?: string;
  fees?: number;
  securityDeposit?: number;
  startDate?: string;
  validDate?: string;
  address?: string;
  dob?: string;
  studentCode?: string;
  profilePhoto?: string;
  profilePhotoFileId?: string;
  registrationFormVersion?: number | null;
  profileCompletionStatus?: ProfileCompletionStatus;
  profileCompletionPercentage?: number;
  profileCompletionSubmittedAt?: string | null;
  profileCompletionUpdatedAt?: string | null;
  customFieldSnapshots?: Array<{
    fieldId: string;
    label: string;
    type: string;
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
  }>;
}

/**
 * Shared cached query for `/students/me` keyed strictly by user ID & organization.
 * Avoids redundant `/students/me` calls when navigating across Student Panel tabs.
 */
export function useStudentProfile() {
  const { user, isAdmin } = useAuth();

  return useQuery<StudentSelfRecord | null>({
    queryKey: ['student-me', user?.id, user?.organizationId],
    queryFn: async () => {
      const response = await api.get('/students/me');
      return response.data?.success ? (response.data.data as StudentSelfRecord) : null;
    },
    enabled: Boolean(user && !isAdmin && user.role === 'student'),
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: 1,
  });
}
