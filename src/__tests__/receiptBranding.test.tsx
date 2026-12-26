import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HostelFeeReceiptView } from '@/components/receipts/HostelFeeReceiptView';
import type { FeeReceiptSnapshot } from '@/types/receipt';
import { printFeeReceipt } from '@/lib/receiptPdf';

function makeSnapshot(overrides: Partial<FeeReceiptSnapshot> = {}): FeeReceiptSnapshot {
  return {
    receiptType: 'FEE',
    receiptNo: 'RCPT-FEE-101',
    invoiceNo: 'INV-FEE-101',
    issuedAt: '2026-12-20T10:00:00.000Z',
    receiptDate: '20 Dec 2026',
    paymentDate: '20 Dec 2026, 03:30 pm',
    status: 'PAID',
    confirmationMessage: 'Payment received successfully.',
    isFullSettlement: true,
    branding: {
      organizationName: 'Indeyes Boys Hostel',
      hostelName: 'Indeyes Boys Hostel',
      branchName: 'Indeyes Boys Hostel',
      tagline: 'Academic Living',
      logo: 'https://ik.imagekit.io/demo/indeyes-logo.png',
      address: '12 Lake Road, Bhopal',
      phone: '+91 98000 11111',
      email: 'office@indeyes.in',
    },
    student: {
      name: 'Arjun Mehta',
      studentId: 'STU-101',
      username: 'arjun101',
      course: 'B.Tech',
      yearSemester: '2nd Year',
      roomNo: 'A-104',
    },
    billing: {
      month: 'December 2026',
      dueDate: '05 Dec 2026',
      paymentDate: '20 Dec 2026',
      billingPeriod: 'December 2026',
      numberOfDays: 'Full Month',
    },
    lineItems: [{ index: 1, particulars: 'Monthly Hostel Fee', amount: 8000 }],
    financials: {
      subtotal: 8000,
      lateFee: 0,
      discount: 0,
      totalAmount: 8000,
      amountPaid: 8000,
      remainingBalance: 0,
    },
    paymentDetails: {
      method: 'UPI',
      transactionId: 'UTR123456789',
      paidAmount: 8000,
      paymentStatus: 'Success',
      bankOrApp: 'UPI',
      receivedBy: 'Warden Sharma',
    },
    verificationUrl: 'https://www.hosteliq.in/verify-receipt?no=RCPT-FEE-101',
    notes: ['Computer-generated receipt.'],
    ...overrides,
  };
}

describe('Tenant-Branded Hostel Fee & Deposit Receipts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders distinct official hostel names, logos, and subtle Powered by Hosteliq footer across 3 tenants', () => {
    const tenants = [
      {
        name: 'Indeyes Boys Hostel',
        logo: 'https://ik.imagekit.io/demo/indeyes-logo.png',
        receiptNo: 'RCPT-IND-1',
      },
      {
        name: 'Sunrise Girls Hostel',
        logo: 'https://ik.imagekit.io/demo/sunrise-logo.png',
        receiptNo: 'RCPT-SUN-1',
      },
      {
        name: 'Green Residency',
        logo: '',
        receiptNo: 'RCPT-GRN-1',
      },
    ];

    for (const t of tenants) {
      const { unmount } = render(
        <HostelFeeReceiptView
          receipt={makeSnapshot({
            receiptNo: t.receiptNo,
            branding: {
              organizationName: t.name,
              hostelName: t.name,
              branchName: t.name,
              tagline: '',
              logo: t.logo,
              address: 'Official Campus Address',
              phone: '',
              email: '',
            },
          })}
        />
      );

      expect(screen.getByRole('heading', { name: t.name })).toBeInTheDocument();
      expect(screen.getByText('FEE PAYMENT RECEIPT')).toBeInTheDocument();
      expect(screen.getByText(/Powered by/i)).toBeInTheDocument();
      expect(screen.queryByText(/Managed with/i)).not.toBeInTheDocument();

      if (t.logo) {
        const img = screen.getByRole('img', { name: `${t.name} logo` });
        expect(img).toHaveAttribute('src', t.logo);
        expect(img).toHaveAttribute('crossorigin', 'anonymous');
      } else {
        // Missing logo renders monogram fallback instead of broken img or Hosteliq logo
        expect(screen.queryByRole('img', { name: `${t.name} logo` })).not.toBeInTheDocument();
        expect(screen.getByLabelText(`${t.name} monogram`)).toBeInTheDocument();
      }

      unmount();
    }
  });

  it('renders standalone Security Deposit receipt using the exact same hostel branding template', () => {
    render(
      <HostelFeeReceiptView
        receipt={makeSnapshot({
          receiptType: 'SECURITY_DEPOSIT',
          receiptNo: 'RCPT-DEP-501',
          lineItems: [{ index: 1, particulars: 'Security Deposit (Refundable Liability)', amount: 5000 }],
          financials: {
            subtotal: 5000,
            lateFee: 0,
            discount: 0,
            totalAmount: 5000,
            amountPaid: 5000,
            remainingBalance: 0,
          },
        })}
      />
    );

    expect(screen.getByRole('heading', { name: 'Indeyes Boys Hostel' })).toBeInTheDocument();
    expect(screen.getByText('SECURITY DEPOSIT RECEIPT')).toBeInTheDocument();
    expect(screen.getByText(/Total Deposit Received/i)).toBeInTheDocument();
    expect(screen.getByText(/Powered by/i)).toBeInTheDocument();
  });

  it('printFeeReceipt does not call window.print() on a blank page when receipt DOM is unmounted', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf');

    await printFeeReceipt(makeSnapshot());

    expect(printSpy).not.toHaveBeenCalled();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith('blob:mock-pdf', '_blank');

    printSpy.mockRestore();
    openSpy.mockRestore();
    createUrlSpy.mockRestore();
  });
});
