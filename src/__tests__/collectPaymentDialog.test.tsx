import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { CollectPaymentDialog } from '@/pages/admin/components/CollectPaymentDialog';
import { feeService } from '@/services/api/fee.service';
import type { Student } from '@/types';

vi.mock('@/services/api/fee.service', () => ({
  feeService: {
    calculatePayableFee: vi.fn(),
  },
}));

const student: Student = {
  id: 'stu-1',
  name: 'Alpesh Bhilware',
  username: 'alpesh123',
  room_no: '101',
  hostel: 'MAIN',
  fees: 5000,
} as Student;

describe('CollectPaymentDialog race safety & accurate status banners', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows Upcoming banner (not grace period) for future due dates and ignores stale out-of-order responses', async () => {
    let resolveDec: (v: unknown) => void = () => {};
    vi.mocked(feeService.calculatePayableFee)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDec = resolve;
          }) as ReturnType<typeof feeService.calculatePayableFee>
      )
      .mockResolvedValueOnce({
        success: true,
        data: {
          studentId: 'stu-1',
          studentName: 'Alpesh Bhilware',
          feeMonth: 'January 2027',
          baseFee: 5000,
          paidAmount: 0,
          outstandingAmount: 5000,
          applicableLateFee: 0,
          overdueDays: 0,
          gracePeriodDays: 5,
          lateFeePerDay: 20,
          isOverdue: false,
          dueDate: '2027-01-18T00:00:00.000Z',
          discount: 0,
          depositDue: 0,
          totalPayable: 5000,
          status: 'unpaid',
        },
      });

    const { rerender } = render(
      <CollectPaymentDialog
        open
        onOpenChange={() => {}}
        selectedStudent={student}
        initialValues={{
          pMonth: 'December 2026',
          pAmount: 5000,
          pLateFee: 0,
          pDiscount: 0,
          pDeposit: 0,
          pReceived: 5000,
          pMode: 'upi',
          pNotes: '',
        }}
        monthOptions={['December 2026', 'January 2027']}
        onSubmit={async () => {}}
      />
    );

    // Rerender with another student/month triggering a newer request while December is still in flight
    rerender(
      <CollectPaymentDialog
        open
        onOpenChange={() => {}}
        selectedStudent={{ ...student, id: 'stu-2', name: 'Riya' }}
        initialValues={{
          pMonth: 'January 2027',
          pAmount: 5000,
          pLateFee: 0,
          pDiscount: 0,
          pDeposit: 0,
          pReceived: 5000,
          pMode: 'upi',
          pNotes: '',
        }}
        monthOptions={['December 2026', 'January 2027']}
        onSubmit={async () => {}}
      />
    );

    expect(await screen.findByText(/Upcoming cycle/i)).toBeInTheDocument();
    expect(screen.queryByText(/Within grace period/i)).not.toBeInTheDocument();

    // Now resolve the stale earlier December response (paid / ₹40 late fee) -> MUST be ignored!
    await act(async () => {
      resolveDec({
        success: true,
        data: {
          studentId: 'stu-1',
          studentName: 'Alpesh Bhilware',
          feeMonth: 'December 2026',
          baseFee: 5000,
          paidAmount: 5040,
          outstandingAmount: 0,
          applicableLateFee: 40,
          overdueDays: 7,
          isOverdue: true,
          dueDate: '2026-12-18T00:00:00.000Z',
          discount: 0,
          depositDue: 0,
          totalPayable: 0,
          status: 'paid',
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Upcoming cycle/i)).toBeInTheDocument();
      expect(screen.queryByText(/Already Paid for December 2026/i)).not.toBeInTheDocument();
      expect(screen.getByText('January 2027', { selector: 'span.font-semibold' })).toBeInTheDocument();
    });
  });

  it('shows exact grace period day count when past due within grace window', async () => {
    vi.mocked(feeService.calculatePayableFee).mockResolvedValueOnce({
      success: true,
      data: {
        studentId: 'stu-1',
        studentName: 'Alpesh Bhilware',
        feeMonth: 'December 2026',
        baseFee: 5000,
        paidAmount: 0,
        outstandingAmount: 5000,
        applicableLateFee: 0,
        overdueDays: 3,
        gracePeriodDays: 5,
        lateFeePerDay: 20,
        isOverdue: false,
        dueDate: '2026-12-23T00:00:00.000Z',
        discount: 0,
        depositDue: 0,
        totalPayable: 5000,
        status: 'unpaid',
      },
    });

    render(
      <CollectPaymentDialog
        open
        onOpenChange={() => {}}
        selectedStudent={student}
        initialValues={{
          pMonth: 'December 2026',
          pAmount: 5000,
          pLateFee: 0,
          pDiscount: 0,
          pDeposit: 0,
          pReceived: 5000,
          pMode: 'upi',
          pNotes: '',
        }}
        monthOptions={['December 2026', 'January 2027']}
        onSubmit={async () => {}}
      />
    );

    expect(await screen.findByText(/Within grace period \(3 of 5 days past/i)).toBeInTheDocument();
  });
});
