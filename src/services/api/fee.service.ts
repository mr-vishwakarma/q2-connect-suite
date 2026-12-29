import { api } from '@/lib/api';
import { ApiResponse, CollectPaymentPayload, Fee, Payment, SecurityDeposit, Student } from '@/types';

export interface FeeDashboardSummary {
  totalStudents?: number | null;
  totalExpected?: number | null;
  totalCollected?: number | null;
  totalPending?: number | null;
  overdueAmount?: number | null;
  upcomingAmount?: number | null;
  collectionRate?: number | null;
}

export interface FeeDashboardData {
  students: Student[];
  fees: Fee[];
  payments: Payment[];
  deposits: SecurityDeposit[];
  summary?: FeeDashboardSummary | null;
  total: number;
  totalPages: number;
  page: number;
}

export interface CollectFeeResponseData {
  payment?: Payment;
  feeReceipt?: Record<string, unknown> | null;
  depositReceipt?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface SendFeeReminderResponseData {
  sent?: boolean;
  emailSent?: boolean;
  message?: string;
}

export interface StudentFeeSummaryData {
  student: {
    _id: string;
    name: string;
    username: string;
    roomNo: string | null;
    hostel: string;
    fees: number | null;
    securityDeposit?: number;
    studentCode?: string;
  };
  summary: {
    totalHostelFeesBilled: number;
    hostelFeesPaid: number;
    hostelFeesOutstanding: number;
    securityDepositRequired: number;
    securityDepositPaid: number;
    securityDepositBalance: number;
    inlineDepositPaid: number;
    overallAmountCollected: number;
    totalPayments: number;
  };
  deposits: Array<{
    _id: string;
    receiptNo?: string;
    amount?: number;
    paidAmount?: number;
    paymentMode?: 'cash' | 'upi' | 'bank';
    status?: 'pending' | 'collected' | 'held' | 'refunded' | 'forfeited';
    collectedDate?: string;
    adminName?: string;
    notes?: string;
  }>;
  settings: {
    lateFeePerDay: number;
    gracePeriodDays: number;
  };
  hasLateFeeNotice: boolean;
}

export interface PaginatedFeeListResponse<T> {
  success: boolean;
  count: number;
  total: number;
  page: number;
  totalPages: number;
  limit: number;
  data: T[];
}

export interface StudentFeeItem {
  _id: string;
  month: string;
  amount: number;
  paidDate: string | null;
  paymentMode: 'cash' | 'upi' | 'bank';
  status: 'paid' | 'unpaid' | 'partial';
  lateFee: number;
  discount: number;
  paidAmount: number;
  dueDate: string | null;
  receiptNo: string | null;
}

export interface StudentPaymentItem {
  _id: string;
  receiptNo: string;
  amount: number;
  lateFee: number;
  discount: number;
  securityDeposit: number;
  paymentMode: 'cash' | 'upi' | 'bank';
  paymentDate: string;
  month: string;
  adminName: string | null;
  notes: string | null;
  receiptUrl?: string | null;
}

export const feeService = {
  async getFeeDashboard(params?: { hostel?: string; page?: number; limit?: number; sortBy?: string; sortOrder?: 'asc' | 'desc' }): Promise<ApiResponse<FeeDashboardData>> {
    const res = await api.get('/fees/dashboard', { params });
    return res.data;
  },

  async calculatePayableFee(params: { studentId: string; feeMonth: string; hostelId?: string }): Promise<ApiResponse<{
    studentId: string;
    studentName: string;
    feeMonth: string;
    baseFee: number;
    paidAmount: number;
    outstandingAmount: number;
    applicableLateFee: number;
    overdueDays: number;
    chargeableDays?: number;
    gracePeriodDays?: number;
    lateFeePerDay?: number;
    isOverdue: boolean;
    dueDate: string | null;
    discount: number;
    depositDue: number;
    isDepositFullyPaid?: boolean;
    securityDepositRequired?: number;
    securityDepositCollected?: number;
    totalPayable: number;
    status: string;
  }>> {
    const res = await api.get('/fees/calculate', {
      params: {
        studentId: params.studentId,
        month: params.feeMonth,
        feeMonth: params.feeMonth,
        hostelId: params.hostelId,
      },
    });
    return res.data;
  },

  async collectFee(payload: CollectPaymentPayload): Promise<ApiResponse<CollectFeeResponseData>> {
    const res = await api.post('/fees/collect', payload);
    return res.data;
  },

  async getStudentFees(studentId: string): Promise<ApiResponse<Fee[]>> {
    const res = await api.get('/fees', { params: { studentId } });
    return res.data;
  },

  async getStudentPayments(studentId: string): Promise<ApiResponse<Payment[]>> {
    const res = await api.get('/fees/payments', { params: { studentId } });
    return res.data;
  },

  async sendFeeReminder(studentId: string, month?: string): Promise<ApiResponse<SendFeeReminderResponseData>> {
    const res = await api.post(`/fees/send-reminder/${studentId}`, { month });
    return res.data;
  },

  async getSecurityDeposits(params?: { studentId?: string; hostel?: string; status?: string }): Promise<ApiResponse<SecurityDeposit[]>> {
    const res = await api.get('/fees/deposits', { params });
    return res.data;
  },

  async getStudentFeeSummary(): Promise<ApiResponse<StudentFeeSummaryData>> {
    const res = await api.get('/fees/student-summary');
    return res.data;
  },

  async getMyFees(params?: { page?: number; limit?: number; status?: string; search?: string }): Promise<PaginatedFeeListResponse<StudentFeeItem>> {
    const res = await api.get('/fees', { params });
    return res.data;
  },

  async getMyPayments(params?: { page?: number; limit?: number; paymentMode?: string; search?: string }): Promise<PaginatedFeeListResponse<StudentPaymentItem>> {
    const res = await api.get('/fees/payments', { params });
    return res.data;
  },
};
