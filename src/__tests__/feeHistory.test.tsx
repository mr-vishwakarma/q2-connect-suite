import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import FeeHistory from '@/pages/student/FeeHistory';
import { feeService, type StudentFeeSummaryData, type StudentFeeItem, type StudentPaymentItem } from '@/services/api/fee.service';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'stu-1', name: 'Ram Vishwakarma', username: 'ramv', role: 'student', organizationId: 'org-1' },
    loading: false,
    isAdmin: false,
  }),
}));

vi.mock('@/components/dashboard/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="student-layout">{children}</div>
  ),
}));

vi.mock('@/components/receipts/HostelFeeReceiptModal', () => ({
  HostelFeeReceiptModal: ({ open, receiptNo }: { open: boolean; receiptNo: string }) =>
    open ? <div data-testid="receipt-modal">Receipt Modal: {receiptNo}</div> : null,
}));

vi.mock('@/services/api/fee.service', () => ({
  feeService: {
    getStudentFeeSummary: vi.fn(),
    getMyFees: vi.fn(),
    getMyPayments: vi.fn(),
  },
}));

const BASE_SUMMARY: StudentFeeSummaryData = {
  student: {
    _id: 'stu-1',
    name: 'Ram Vishwakarma',
    username: 'ramv',
    roomNo: 'A-204',
    hostel: 'Hosteliq Demo Residency',
    fees: 8000,
    securityDeposit: 5000,
    studentCode: 'HQ-204',
  },
  summary: {
    totalHostelFeesBilled: 8000,
    hostelFeesPaid: 8000,
    hostelFeesOutstanding: 0,
    securityDepositRequired: 5000,
    securityDepositPaid: 5000,
    securityDepositBalance: 0,
    inlineDepositPaid: 0,
    overallAmountCollected: 13000,
    totalPayments: 1,
  },
  deposits: [
    {
      _id: 'dep-1',
      receiptNo: 'RCPT-DEP-372991-A10V',
      amount: 5000,
      paidAmount: 5000,
      paymentMode: 'cash',
      status: 'collected',
      collectedDate: '2026-12-20T00:00:00.000Z',
      adminName: 'Warden',
    },
  ],
  settings: { lateFeePerDay: 20, gracePeriodDays: 5 },
  hasLateFeeNotice: false,
};

const PAID_FEE: StudentFeeItem = {
  _id: 'fee-dec-2026',
  month: 'December 2026',
  amount: 8000,
  paidDate: '2026-12-20T00:00:00.000Z',
  paymentMode: 'cash',
  status: 'paid',
  lateFee: 0,
  discount: 0,
  paidAmount: 8000,
  dueDate: '2026-12-20T00:00:00.000Z',
  receiptNo: 'RCPT-FEE-372991-8FHF',
};

const PAID_PAYMENT: StudentPaymentItem = {
  _id: 'pay-1',
  receiptNo: 'RCPT-FEE-372991-8FHF',
  amount: 8000,
  lateFee: 0,
  discount: 0,
  securityDeposit: 0,
  paymentMode: 'cash',
  paymentDate: '2026-12-20T00:00:00.000Z',
  month: 'December 2026',
  adminName: 'Warden',
  notes: null,
};

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/student/fee-history']}>
        <FeeHistory />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Student My Fees Redesign (FeeHistory)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(feeService.getStudentFeeSummary).mockResolvedValue({
      success: true,
      data: BASE_SUMMARY,
    });
    vi.mocked(feeService.getMyFees).mockResolvedValue({
      success: true,
      count: 1,
      total: 1,
      page: 1,
      totalPages: 1,
      limit: 10,
      data: [PAID_FEE],
    });
    vi.mocked(feeService.getMyPayments).mockResolvedValue({
      success: true,
      count: 1,
      total: 1,
      page: 1,
      totalPages: 1,
      limit: 10,
      data: [PAID_PAYMENT],
    });
  });

  it('renders exactly 4 summary cards with strict monthly-vs-deposit separation and paid current invoice', async () => {
    renderPage();

    expect(await screen.findByTestId('summary-total-hostel-fees')).toHaveTextContent('₹8,000');
    expect(screen.getByTestId('summary-total-fees-paid')).toHaveTextContent('₹8,000');
    expect(screen.getByTestId('summary-outstanding-fees')).toHaveTextContent('₹0');
    expect(screen.getByTestId('summary-deposit-paid')).toHaveTextContent('₹5,000');
    expect(screen.getByTestId('summary-deposit-remaining')).toHaveTextContent('₹0');

    // Deposit MUST NOT leak into monthly totals
    expect(screen.getByTestId('summary-total-hostel-fees')).not.toHaveTextContent('13,000');
    expect(screen.getByTestId('summary-total-fees-paid')).not.toHaveTextContent('13,000');

    // Hero current-month card shows Paid · Settled with receipt actions and NO Pay Now button
    const heroCard = await screen.findByTestId('current-month-fee-card');
    expect(heroCard).toHaveTextContent('December 2026');
    expect(heroCard).toHaveTextContent('Paid · Settled');
    expect(screen.queryByRole('button', { name: /Pay Now|Pay Outstanding/i })).not.toBeInTheDocument();

    // Compact non-duplicate row inside Invoice History for current month
    expect(screen.getByTestId('invoice-row-current-fee-dec-2026')).toHaveTextContent('Shown above');

    // Security Deposit card shows 100% real-data progress bar
    const progress = screen.getByRole('progressbar', { name: /Security deposit payment progress/i });
    expect(progress).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByTestId('security-deposit-card')).toHaveTextContent('RCPT-DEP-372991-A10V');

    // Clicking View Receipt opens the authoritative receipt modal
    fireEvent.click(screen.getByRole('button', { name: /View Receipt \(RCPT-FEE-372991-8FHF\)/i }));
    expect(await screen.findByTestId('receipt-modal')).toHaveTextContent('RCPT-FEE-372991-8FHF');
  });

  it('handles unpaid, partially paid, and overdue invoices accurately', async () => {
    const overdueFee: StudentFeeItem = {
      ...PAID_FEE,
      _id: 'fee-overdue',
      month: 'November 2025',
      status: 'unpaid',
      paidAmount: 0,
      paidDate: null,
      dueDate: '2025-11-10T00:00:00.000Z',
      receiptNo: null,
    };
    const partialFee: StudentFeeItem = {
      ...PAID_FEE,
      _id: 'fee-partial',
      month: 'December 2026',
      status: 'partial',
      paidAmount: 3000,
      dueDate: '2099-12-20T00:00:00.000Z',
      receiptNo: null,
    };

    vi.mocked(feeService.getMyFees).mockResolvedValue({
      success: true,
      count: 2,
      total: 2,
      page: 1,
      totalPages: 1,
      limit: 10,
      data: [partialFee, overdueFee],
    });
    vi.mocked(feeService.getMyPayments).mockResolvedValue({
      success: true,
      count: 0,
      total: 0,
      page: 1,
      totalPages: 1,
      limit: 10,
      data: [],
    });

    renderPage();

    const heroCard = await screen.findByTestId('current-month-fee-card');
    expect(heroCard).toHaveTextContent('Partially Paid');
    expect(heroCard).toHaveTextContent('₹5,000');
    expect(heroCard).toHaveTextContent('Pending Offline Settlement');

    // Overdue invoice badge rendered accurately in history
    expect(screen.getAllByText('Overdue').length).toBeGreaterThanOrEqual(1);
  });

  it('renders held/refunded/forfeited deposit statuses accurately without mislabeling as Partially Paid and handles null dates/modes safely', async () => {
    vi.mocked(feeService.getStudentFeeSummary).mockResolvedValue({
      success: true,
      data: {
        ...BASE_SUMMARY,
        summary: {
          ...BASE_SUMMARY.summary,
          securityDepositPaid: 2000,
          securityDepositBalance: 3000,
        },
        deposits: [
          {
            _id: 'dep-held',
            receiptNo: 'SD-HELD-1',
            amount: 5000,
            paidAmount: 2000,
            status: 'held',
            collectedDate: undefined,
            paymentMode: undefined,
          },
          {
            _id: 'dep-refunded',
            receiptNo: 'SD-REF-1',
            amount: 5000,
            paidAmount: 5000,
            status: 'refunded',
            collectedDate: undefined,
            paymentMode: undefined,
          },
          {
            _id: 'dep-forfeited',
            receiptNo: 'SD-FOR-1',
            amount: 5000,
            paidAmount: 5000,
            status: 'forfeited',
            collectedDate: undefined,
            paymentMode: undefined,
          },
        ],
      },
    });

    renderPage();

    const depositCard = await screen.findByTestId('security-deposit-card');
    expect(depositCard).toHaveTextContent('Held');
    expect(depositCard).toHaveTextContent('Refunded');
    expect(depositCard).toHaveTextContent('Forfeited');
    expect(depositCard).toHaveTextContent('Collection date pending');
    expect(depositCard).not.toHaveTextContent('Invalid Date');
    expect(depositCard).not.toHaveTextContent('CASH');

    const progress = screen.getByRole('progressbar', { name: /Security deposit payment progress/i });
    expect(progress).toHaveAttribute('aria-valuenow', '40');
  });

  it('shows clean empty states when student has no invoices and no deposits', async () => {
    vi.mocked(feeService.getStudentFeeSummary).mockResolvedValue({
      success: true,
      data: {
        ...BASE_SUMMARY,
        summary: {
          totalHostelFeesBilled: 0,
          hostelFeesPaid: 0,
          hostelFeesOutstanding: 0,
          securityDepositRequired: 5000,
          securityDepositPaid: 0,
          securityDepositBalance: 5000,
          inlineDepositPaid: 0,
          overallAmountCollected: 0,
          totalPayments: 0,
        },
        deposits: [],
      },
    });
    vi.mocked(feeService.getMyFees).mockResolvedValue({
      success: true,
      count: 0,
      total: 0,
      page: 1,
      totalPages: 1,
      limit: 10,
      data: [],
    });
    vi.mocked(feeService.getMyPayments).mockResolvedValue({
      success: true,
      count: 0,
      total: 0,
      page: 1,
      totalPages: 1,
      limit: 10,
      data: [],
    });

    renderPage();

    expect(await screen.findByText('No current billing invoice yet')).toBeInTheDocument();
    expect(screen.getByText('No invoices available yet')).toBeInTheDocument();
    expect(screen.getByText('No deposit receipts recorded yet')).toBeInTheDocument();
  });

  it('displays error banner with working Retry button when summary API fails', async () => {
    vi.mocked(feeService.getStudentFeeSummary)
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce({ success: true, data: BASE_SUMMARY });

    renderPage();

    expect(await screen.findByText('Could not load your financial summary')).toBeInTheDocument();
    expect(screen.getByText('Network offline')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.getByTestId('summary-total-hostel-fees')).toHaveTextContent('₹8,000');
    });
  });

  it('switches cleanly between Invoices and Receipts tabs and applies status filters', async () => {
    renderPage();

    await screen.findByTestId('current-month-fee-card');

    fireEvent.click(screen.getByRole('button', { name: 'Outstanding' }));
    await waitFor(() => {
      expect(feeService.getMyFees).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'unpaid', page: 1 })
      );
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Receipts' }));
    expect(await screen.findByRole('button', { name: 'Online' })).toBeInTheDocument();
  });
});
