import { api } from '@/lib/api';

export type TicketCategory =
  | 'LOGIN_AUTH'
  | 'STUDENT_MANAGEMENT'
  | 'FEES_PAYMENTS'
  | 'ROOMS_BEDS'
  | 'REGISTRATION_ONBOARDING'
  | 'SUBSCRIPTION_BILLING'
  | 'TECHNICAL_ISSUE'
  | 'FEATURE_REQUEST'
  | 'OTHER';

export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type TicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_FOR_HOSTEL'
  | 'RESOLVED'
  | 'CLOSED';

export const TICKET_CATEGORIES: TicketCategory[] = [
  'LOGIN_AUTH',
  'STUDENT_MANAGEMENT',
  'FEES_PAYMENTS',
  'ROOMS_BEDS',
  'REGISTRATION_ONBOARDING',
  'SUBSCRIPTION_BILLING',
  'TECHNICAL_ISSUE',
  'FEATURE_REQUEST',
  'OTHER',
];

export const TICKET_PRIORITIES: TicketPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export const TICKET_STATUSES: TicketStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_HOSTEL',
  'RESOLVED',
  'CLOSED',
];

export const ALLOWED_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['IN_PROGRESS', 'WAITING_FOR_HOSTEL', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'WAITING_FOR_HOSTEL', 'RESOLVED', 'CLOSED'],
  WAITING_FOR_HOSTEL: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['OPEN', 'IN_PROGRESS', 'CLOSED'],
  CLOSED: [],
};

export interface SupportTicketAttachment {
  mediaId: string | null;
  fileId: string;
  fileName: string;
  originalName?: string;
  mimeType: string;
  size: number;
  uploadedAt?: string | null;
  isPrivate?: boolean;
  downloadEndpoint?: string;
}

export interface SupportTicketMessage {
  _id: string;
  ticketId: string;
  organizationId?: string;
  senderId?: string;
  senderName: string;
  senderRole: 'admin' | 'warden' | 'super_admin';
  body: string;
  isInternal: boolean;
  attachments: SupportTicketAttachment[];
  editedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface SupportTicketStatusHistoryItem {
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus;
  reason?: string;
  actorName?: string;
  actorRole?: string;
  isInternal?: boolean;
  changedAt: string;
}

export interface PopulatedRef {
  _id: string;
  name?: string;
  email?: string;
  role?: string;
  code?: string;
  slug?: string;
  contactEmail?: string;
}

export interface SupportTicket {
  _id: string;
  ticketNumber: string;
  organizationId: string | PopulatedRef;
  hostelId?: string | PopulatedRef | null;
  hostelCode?: string | null;
  createdBy: string | PopulatedRef;
  createdByRole: 'admin' | 'warden' | 'super_admin';
  assignedTo?: string | PopulatedRef | null;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  description: string;
  attachments: SupportTicketAttachment[];
  messageCount: number;
  lastMessageAt: string;
  lastMessageByRole?: 'admin' | 'warden' | 'super_admin' | null;
  resolution?: {
    summary?: string;
    resolvedBy?: string | null;
    resolvedAt?: string | null;
    closedBy?: string | null;
    closedAt?: string | null;
  };
  reopenCount?: number;
  lastReopenedAt?: string | null;
  statusHistory?: SupportTicketStatusHistoryItem[];
  messages?: SupportTicketMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface SupportTicketListResponse {
  success: boolean;
  data: SupportTicket[];
  summary: Record<string, number>;
  pagination: SupportTicketPagination;
}

export interface CreateTicketPayload {
  category: TicketCategory;
  priority: TicketPriority;
  subject: string;
  description: string;
  hostelId?: string;
  attachments?: File[];
}

export interface AddMessagePayload {
  body: string;
  isInternal?: boolean;
  attachments?: File[];
}

export interface UpdateTicketPayload {
  status?: TicketStatus;
  priority?: TicketPriority;
  assignedTo?: string | null;
  resolutionSummary?: string;
  reason?: string;
}

export interface SignedAttachmentResponse {
  url: string;
  expiresIn: number;
  fileId: string;
  fileName: string;
  mimeType: string;
  size: number;
}

function buildMessageFormData(payload: AddMessagePayload, includeInternal: boolean): FormData {
  const formData = new FormData();
  formData.append('body', payload.body);
  if (includeInternal && payload.isInternal) {
    formData.append('isInternal', 'true');
  }
  if (payload.attachments && payload.attachments.length > 0) {
    payload.attachments.forEach((file) => {
      formData.append('attachments', file);
    });
  }
  return formData;
}

export const supportTicketService = {
  async getTickets(params?: {
    status?: string;
    priority?: string;
    category?: string;
    hostelId?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<SupportTicketListResponse> {
    const res = await api.get('/support-tickets', { params });
    return res.data;
  },

  async getTicketById(id: string): Promise<SupportTicket> {
    const res = await api.get(`/support-tickets/${id}`);
    return res.data.data;
  },

  async getMessages(
    id: string,
    params?: { page?: number; limit?: number }
  ): Promise<{ data: SupportTicketMessage[]; pagination: SupportTicketPagination }> {
    const res = await api.get(`/support-tickets/${id}/messages`, { params });
    return { data: res.data.data || [], pagination: res.data.pagination };
  },

  async createTicket(payload: CreateTicketPayload): Promise<{ message: string; data: SupportTicket }> {
    if (payload.attachments && payload.attachments.length > 0) {
      const formData = new FormData();
      formData.append('category', payload.category);
      formData.append('priority', payload.priority);
      formData.append('subject', payload.subject);
      formData.append('description', payload.description);
      if (payload.hostelId) formData.append('hostelId', payload.hostelId);
      payload.attachments.forEach((file) => formData.append('attachments', file));
      const res = await api.post('/support-tickets', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return { message: res.data.message, data: res.data.data };
    }

    const res = await api.post('/support-tickets', {
      category: payload.category,
      priority: payload.priority,
      subject: payload.subject,
      description: payload.description,
      hostelId: payload.hostelId || undefined,
    });
    return { message: res.data.message, data: res.data.data };
  },

  async addMessage(
    id: string,
    payload: AddMessagePayload
  ): Promise<{ data: SupportTicketMessage; ticketStatus?: TicketStatus; message: string }> {
    if (payload.attachments && payload.attachments.length > 0) {
      const formData = buildMessageFormData(payload, false);
      const res = await api.post(`/support-tickets/${id}/messages`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return {
        data: res.data.data,
        ticketStatus: res.data.ticketStatus,
        message: res.data.message,
      };
    }

    const res = await api.post(`/support-tickets/${id}/messages`, { body: payload.body });
    return {
      data: res.data.data,
      ticketStatus: res.data.ticketStatus,
      message: res.data.message,
    };
  },

  async reopenTicket(id: string, reason: string): Promise<{ message: string; data: SupportTicket }> {
    const res = await api.post(`/support-tickets/${id}/reopen`, { reason });
    return { message: res.data.message, data: res.data.data };
  },

  async getAttachmentUrl(ticketId: string, mediaId: string): Promise<SignedAttachmentResponse> {
    const res = await api.get(`/support-tickets/${ticketId}/attachments/${mediaId}`);
    return res.data.data;
  },

  async updateStatus(
    id: string,
    payload: UpdateTicketPayload
  ): Promise<{ message: string; data: SupportTicket }> {
    const res = await api.patch(`/super-admin/support-tickets/${id}`, payload);
    return { message: res.data.message, data: res.data.data };
  },

  // Super Admin endpoints
  async listAllSuperAdmin(params?: {
    status?: string;
    priority?: string;
    category?: string;
    organizationId?: string;
    assignedTo?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<SupportTicketListResponse> {
    const res = await api.get('/super-admin/support-tickets', { params });
    return res.data;
  },

  async getDetailSuperAdmin(id: string): Promise<SupportTicket> {
    const res = await api.get(`/super-admin/support-tickets/${id}`);
    return res.data.data;
  },

  async getMessagesSuperAdmin(
    id: string,
    params?: { page?: number; limit?: number }
  ): Promise<{ data: SupportTicketMessage[]; pagination: SupportTicketPagination }> {
    const res = await api.get(`/super-admin/support-tickets/${id}/messages`, { params });
    return { data: res.data.data || [], pagination: res.data.pagination };
  },

  async updateTicketSuperAdmin(
    id: string,
    payload: UpdateTicketPayload
  ): Promise<{ message: string; data: SupportTicket }> {
    const res = await api.patch(`/super-admin/support-tickets/${id}`, payload);
    return { message: res.data.message, data: res.data.data };
  },

  async replySuperAdmin(
    id: string,
    payload: AddMessagePayload
  ): Promise<{ data: SupportTicketMessage; ticketStatus?: TicketStatus; message: string }> {
    if (payload.attachments && payload.attachments.length > 0) {
      const formData = buildMessageFormData(payload, true);
      const res = await api.post(`/super-admin/support-tickets/${id}/messages`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return {
        data: res.data.data,
        ticketStatus: res.data.ticketStatus,
        message: res.data.message,
      };
    }

    const res = await api.post(`/super-admin/support-tickets/${id}/messages`, {
      body: payload.body,
      isInternal: Boolean(payload.isInternal),
    });
    return {
      data: res.data.data,
      ticketStatus: res.data.ticketStatus,
      message: res.data.message,
    };
  },

  async getAttachmentUrlSuperAdmin(
    ticketId: string,
    mediaId: string
  ): Promise<SignedAttachmentResponse> {
    const res = await api.get(`/super-admin/support-tickets/${ticketId}/attachments/${mediaId}`);
    return res.data.data;
  },
};

export default supportTicketService;
