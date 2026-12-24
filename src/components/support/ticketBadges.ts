import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '@/services/api/supportTicket.service';

export interface BadgeMeta {
  label: string;
  className: string;
}

export const TICKET_STATUS_META: Record<TicketStatus, BadgeMeta> = {
  OPEN: {
    label: 'Open',
    className: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  WAITING_FOR_HOSTEL: {
    label: 'Waiting for Hostel',
    className: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  },
  RESOLVED: {
    label: 'Resolved',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  CLOSED: {
    label: 'Closed',
    className: 'bg-zinc-600/20 text-zinc-400 border-zinc-600/30',
  },
};

export const TICKET_PRIORITY_META: Record<TicketPriority, BadgeMeta> = {
  LOW: {
    label: 'Low',
    className: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  },
  MEDIUM: {
    label: 'Medium',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  HIGH: {
    label: 'High',
    className: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  },
  URGENT: {
    label: 'Urgent',
    className: 'bg-red-500/15 text-red-300 border-red-500/30',
  },
};

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  LOGIN_AUTH: 'Login & Auth',
  STUDENT_MANAGEMENT: 'Student Management',
  FEES_PAYMENTS: 'Fees & Payments',
  ROOMS_BEDS: 'Rooms & Beds',
  REGISTRATION_ONBOARDING: 'Registration & Onboarding',
  SUBSCRIPTION_BILLING: 'Subscription & Billing',
  TECHNICAL_ISSUE: 'Technical Issue',
  FEATURE_REQUEST: 'Feature Request',
  OTHER: 'Other',
};

export const ALLOWED_SUPPORT_ATTACHMENT_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

export const MAX_SUPPORT_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_SUPPORT_ATTACHMENTS = 5;

export function formatAttachmentSize(bytes?: number): string {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateSupportAttachmentSelection(
  existingCount: number,
  incoming: File[]
): { accepted: File[]; error: string | null } {
  const remaining = MAX_SUPPORT_ATTACHMENTS - existingCount;
  if (remaining <= 0) {
    return {
      accepted: [],
      error: `Maximum of ${MAX_SUPPORT_ATTACHMENTS} attachments allowed.`,
    };
  }

  const accepted: File[] = [];
  for (const file of incoming) {
    if (accepted.length >= remaining) {
      return {
        accepted,
        error: `Only ${MAX_SUPPORT_ATTACHMENTS} attachments can be attached at a time.`,
      };
    }
    if (!ALLOWED_SUPPORT_ATTACHMENT_MIMES.includes(file.type)) {
      return {
        accepted,
        error: `"${file.name}" is not supported. Allowed formats: JPEG, PNG, WebP, or PDF.`,
      };
    }
    if (file.size > MAX_SUPPORT_ATTACHMENT_BYTES) {
      return {
        accepted,
        error: `"${file.name}" exceeds the 5 MB attachment limit.`,
      };
    }
    accepted.push(file);
  }
  return { accepted, error: null };
}
