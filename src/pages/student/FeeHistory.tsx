import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertCircle, Download, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'react-toastify';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { feeService, StudentFeeItem, StudentPaymentItem } from '@/services/api/fee.service';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { ReceiptData, SecurityDepositReceiptData } from '@/lib/receiptPdf';
import { FeeSummaryGrid } from '@/components/student/fees/FeeSummaryGrid';
import { CurrentMonthFeeCard } from '@/components/student/fees/CurrentMonthFeeCard';
import {
  InvoiceHistorySection,
  type FeeStatusFilter,
  type PaymentModeFilter,
} from '@/components/student/fees/InvoiceHistorySection';
import { SecurityDepositCard } from '@/components/student/fees/SecurityDepositCard';
import {
  CurrentMonthFeeSkeleton,
  SecurityDepositSkeleton,
  SummaryCardsSkeleton,
} from '@/components/student/fees/FeesSkeletons';
import {
  deriveCurrentInvoice,
  findPaymentForInvoice,
  isSafeHttpUrl,
  type SecurityDepositRecord,
} from '@/components/student/fees/feeStatus';

const HostelFeeReceiptModal = lazy(() =>
  import('@/components/receipts/HostelFeeReceiptModal').then((m) => ({
    default: m.HostelFeeReceiptModal,
  }))
);

const PAGE_LIMIT = 10;

export default function FeeHistory() {
  const { user, loading: authLoading, isAdmin } = useAuth();
  const navigate = useNavigate();

  // History view & filters
  const [historyView, setHistoryView] = useState<'invoices' | 'receipts'>('invoices');

  const [feePage, setFeePage] = useState(1);
  const [feeStatus, setFeeStatus] = useState<FeeStatusFilter>('all');
  const [feeSearchInput, setFeeSearchInput] = useState('');
  const [debouncedFeeSearch, setDebouncedFeeSearch] = useState('');

  const [payPage, setPayPage] = useState(1);
  const [payMode, setPayMode] = useState<PaymentModeFilter>('all');
  const [paySearchInput, setPaySearchInput] = useState('');
  const [debouncedPaySearch, setDebouncedPaySearch] = useState('');

  // Receipt modal & export state
  const [previewReceiptNo, setPreviewReceiptNo] = useState<string | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [downloadingStatement, setDownloadingStatement] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate('/login');
    if (!authLoading && isAdmin) navigate('/admin/dashboard');
  }, [user, authLoading, isAdmin, navigate]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedFeeSearch((prev) => {
        const next = feeSearchInput.trim();
        if (prev !== next) setFeePage(1);
        return next;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [feeSearchInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPaySearch((prev) => {
        const next = paySearchInput.trim();
        if (prev !== next) setPayPage(1);
        return next;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [paySearchInput]);

  const tenantScopeReady = Boolean(user?.id) && !isAdmin;

  const summaryQuery = useQuery({
    queryKey: ['student-fee-summary', user?.id, user?.organizationId],
    queryFn: async () => {
      const res = await feeService.getStudentFeeSummary();
      if (!res.success || !res.data) {
        throw new Error(res.message || 'Failed to load financial summary');
      }
      return res.data;
    },
    enabled: tenantScopeReady,
    staleTime: 60 * 1000,
  });

  // Unfiltered latest invoices feed ensures the Monthly Hostel Fees hero card
  // stays accurate even while the user filters Invoice History.
  const currentInvoiceQuery = useQuery({
    queryKey: ['student-fees', user?.id, user?.organizationId, 'current-overview'],
    queryFn: () => feeService.getMyFees({ page: 1, limit: 6 }),
    enabled: tenantScopeReady,
    staleTime: 60 * 1000,
  });

  const feesQuery = useQuery({
    queryKey: ['student-fees', user?.id, user?.organizationId, feePage, feeStatus, debouncedFeeSearch],
    queryFn: () =>
      feeService.getMyFees({
        page: feePage,
        limit: PAGE_LIMIT,
        status: feeStatus !== 'all' ? feeStatus : undefined,
        search: debouncedFeeSearch || undefined,
      }),
    enabled: tenantScopeReady,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });

  const paymentsQuery = useQuery({
    queryKey: ['student-payments', user?.id, user?.organizationId, payPage, payMode, debouncedPaySearch],
    queryFn: () =>
      feeService.getMyPayments({
        page: payPage,
        limit: PAGE_LIMIT,
        paymentMode: payMode !== 'all' ? payMode : undefined,
        search: debouncedPaySearch || undefined,
      }),
    enabled: tenantScopeReady,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });

  const student = summaryQuery.data?.student ?? null;
  const summary = summaryQuery.data?.summary ?? null;
  const settings = summaryQuery.data?.settings ?? { lateFeePerDay: 20, gracePeriodDays: 5 };

  const deposits: SecurityDepositRecord[] = useMemo(
    () =>
      (summaryQuery.data?.deposits ?? []).map((d) => ({
        id: d._id,
        receipt_no: d.receiptNo ?? null,
        amount: Number(d.amount ?? 0),
        paid_amount: Number(d.paidAmount ?? 0),
        payment_mode: d.paymentMode ?? null,
        status: d.status ?? 'pending',
        collected_date: d.collectedDate ?? null,
        refund_date: (d as { refundDate?: string | null }).refundDate ?? null,
        admin_name: d.adminName ?? null,
        notes: d.notes ?? null,
      })),
    [summaryQuery.data?.deposits]
  );

  const overviewFees: StudentFeeItem[] = useMemo(
    () => currentInvoiceQuery.data?.data ?? [],
    [currentInvoiceQuery.data?.data]
  );
  const fees: StudentFeeItem[] = useMemo(
    () => feesQuery.data?.data ?? [],
    [feesQuery.data?.data]
  );
  const feeTotalPages = Math.max(feesQuery.data?.totalPages ?? 1, 1);
  const feeTotal = feesQuery.data?.total ?? 0;

  const payments: StudentPaymentItem[] = useMemo(
    () => paymentsQuery.data?.data ?? [],
    [paymentsQuery.data?.data]
  );
  const payTotalPages = Math.max(paymentsQuery.data?.totalPages ?? 1, 1);
  const payTotal = paymentsQuery.data?.total ?? 0;

  const currentInvoice = useMemo(
    () => deriveCurrentInvoice(overviewFees.length > 0 ? overviewFees : fees),
    [overviewFees, fees]
  );

  const currentInvoicePayment = useMemo(
    () => (currentInvoice ? findPaymentForInvoice(currentInvoice, payments) : null),
    [currentInvoice, payments]
  );

  const buildFeeReceiptData = (p: StudentPaymentItem): ReceiptData | null => {
    if (!student) return null;
    const rentPaid = Number(p.amount ?? 0);
    const depositPart = Number(p.securityDeposit ?? 0);
    return {
      receipt_no: p.receiptNo,
      payment_date: p.paymentDate,
      student_name: student.name,
      username: student.username,
      room_no: student.roomNo,
      hostel: student.hostel,
      month: p.month,
      monthly_fee: rentPaid,
      late_fee: Number(p.lateFee ?? 0),
      discount: Number(p.discount ?? 0),
      security_deposit: depositPart,
      amount_paid: rentPaid + depositPart,
      payment_mode: p.paymentMode,
      admin_name: p.adminName,
      notes: p.notes,
    };
  };

  const buildDepositReceiptData = (d: SecurityDepositRecord): SecurityDepositReceiptData | null => {
    if (!student) return null;
    const actualPaid = d.status === 'collected' ? (d.paid_amount > 0 ? d.paid_amount : d.amount) : d.paid_amount;
    return {
      receipt_no: d.receipt_no || `SD-${student.username}`,
      payment_date: d.collected_date || '',
      student_name: student.name,
      username: student.username,
      student_code: student.studentCode,
      room_no: student.roomNo,
      hostel: student.hostel,
      deposit_amount: actualPaid,
      total_required: d.amount,
      previously_paid: 0,
      remaining_balance: Math.max(0, d.amount - actualPaid),
      payment_mode: (d.payment_mode || '').toUpperCase(),
      admin_name: d.admin_name,
      notes: d.notes,
    };
  };

  const openReceiptPreview = (receiptNo: string) => {
    setPreviewReceiptNo(receiptNo);
    setShowReceiptModal(true);
  };

  const downloadReceiptFor = async (p: StudentPaymentItem) => {
    if (isSafeHttpUrl(p.receiptUrl)) {
      window.open(p.receiptUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const receiptData = buildFeeReceiptData(p);
    if (!receiptData) return;
    try {
      const [{ fetchAuthoritativeReceiptSnapshot }, { downloadFeeReceipt }] = await Promise.all([
        import('@/services/api/receipt.service'),
        import('@/lib/receiptPdf'),
      ]);
      const snapshot = await fetchAuthoritativeReceiptSnapshot(p.receiptNo);
      await downloadFeeReceipt(snapshot || receiptData);
    } catch (err) {
      console.error('Failed to download receipt PDF:', err);
      toast.error('Failed to generate receipt PDF');
    }
  };

  const downloadDepositFor = async (d: SecurityDepositRecord) => {
    const rec = buildDepositReceiptData(d);
    if (!rec) return;
    try {
      const [{ fetchAuthoritativeReceiptSnapshot }, { downloadSecurityDepositReceipt }] = await Promise.all([
        import('@/services/api/receipt.service'),
        import('@/lib/receiptPdf'),
      ]);
      const snapshot = await fetchAuthoritativeReceiptSnapshot(d.receipt_no);
      await downloadSecurityDepositReceipt(snapshot || rec);
    } catch (err) {
      console.error('Failed to download security deposit PDF:', err);
      toast.error('Failed to generate security deposit PDF');
    }
  };

  const printDepositFor = async (d: SecurityDepositRecord) => {
    const rec = buildDepositReceiptData(d);
    if (!rec) return;
    try {
      const [{ fetchAuthoritativeReceiptSnapshot }, { printSecurityDepositReceipt }] = await Promise.all([
        import('@/services/api/receipt.service'),
        import('@/lib/receiptPdf'),
      ]);
      const snapshot = await fetchAuthoritativeReceiptSnapshot(d.receipt_no);
      await printSecurityDepositReceipt(snapshot || rec);
    } catch (err) {
      console.error('Failed to print security deposit receipt:', err);
      toast.error('Failed to print security deposit receipt');
    }
  };

  const handleDownloadCombinedStatement = async () => {
    if (!student || downloadingStatement) return;
    try {
      setDownloadingStatement(true);
      toast.info('Generating official payment history statement...');
      const [allPaymentsRes, { downloadHistoryReceipt }] = await Promise.all([
        feeService.getMyPayments({ page: 1, limit: 100 }),
        import('@/lib/receiptPdf'),
      ]);
      const fullPayments = Array.isArray(allPaymentsRes.data) ? allPaymentsRes.data : payments;
      const historyData = {
        student_name: student.name,
        username: student.username,
        room_no: student.roomNo,
        hostel: student.hostel,
        payments: fullPayments.map((p) => ({
          payment_date: p.paymentDate,
          month: Number(p.securityDeposit ?? 0) > 0 ? `${p.month} (incl. deposit)` : p.month,
          amount: Number(p.amount ?? 0) + Number(p.securityDeposit ?? 0),
          payment_mode: p.paymentMode,
          receipt_no: p.receiptNo,
        })),
      };
      await downloadHistoryReceipt(historyData);
      toast.success('Official financial statement downloaded');
    } catch (err) {
      console.error(err);
      toast.error('Failed to download combined statement');
    } finally {
      setDownloadingStatement(false);
    }
  };

  const isRefreshingAll =
    summaryQuery.isFetching ||
    currentInvoiceQuery.isFetching ||
    feesQuery.isFetching ||
    paymentsQuery.isFetching;

  const handleRefreshAll = () => {
    void Promise.all([
      summaryQuery.refetch(),
      currentInvoiceQuery.refetch(),
      feesQuery.refetch(),
      paymentsQuery.refetch(),
    ]);
  };

  if (authLoading) {
    return (
      <DashboardLayout title="My Fees" isAdmin={false}>
        <div className="w-full max-w-[1200px] mx-auto space-y-5 sm:space-y-6">
          <SummaryCardsSkeleton />
          <CurrentMonthFeeSkeleton />
          <SecurityDepositSkeleton />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="My Fees" isAdmin={false}>
      <div className="w-full max-w-[1200px] mx-auto space-y-5 sm:space-y-6 overflow-x-clip">
        {/* 1. Page Introduction, Breadcrumb & Combined Statement Action */}
        <header className="space-y-3 sm:space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                  My Fees
                </h2>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={handleRefreshAll}
                  disabled={isRefreshingAll}
                  aria-label="Refresh fee information"
                  className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </Button>
              </div>

              <Breadcrumb>
                <BreadcrumbList className="text-xs">
                  <BreadcrumbItem>
                    <BreadcrumbLink asChild>
                      <Link to="/student/dashboard" className="text-muted-foreground hover:text-foreground">
                        Dashboard
                      </Link>
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage className="font-medium text-foreground">
                      My Fees
                    </BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>

              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-2xl">
                Manage and track your monthly hostel fees, invoices, payments, and security deposit.
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              disabled={!student || downloadingStatement}
              onClick={handleDownloadCombinedStatement}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-10 border-primary/45 bg-primary/10 hover:bg-primary/20 text-purple-200 hover:text-white font-medium text-xs sm:text-sm gap-2 shrink-0 px-4"
            >
              {downloadingStatement ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>Download Combined Statement</span>
            </Button>
          </div>
        </header>

        {/* 2. Four Financial Summary Cards (Strict 2×2 Mobile, 4-Col Desktop) */}
        {summaryQuery.isError ? (
          <Card role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-foreground">
                    Could not load your financial summary
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {summaryQuery.error instanceof Error
                      ? summaryQuery.error.message
                      : 'Please check your connection and try again.'}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => summaryQuery.refetch()}
                className="min-h-[44px] sm:min-h-9 border-red-500/40 text-red-300 hover:bg-red-500/15"
              >
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : summaryQuery.isLoading || !summary ? (
          <SummaryCardsSkeleton />
        ) : (
          <FeeSummaryGrid summary={summary} />
        )}

        {/* 3. Monthly Hostel Fees (Current Billing Period Hero Card) */}
        {currentInvoiceQuery.isLoading && feesQuery.isLoading ? (
          <CurrentMonthFeeSkeleton />
        ) : currentInvoiceQuery.isError && feesQuery.isError ? (
          <Card role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-foreground">
                Unable to load your current monthly invoice.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void currentInvoiceQuery.refetch();
                  void feesQuery.refetch();
                }}
                className="min-h-[44px] sm:min-h-8 border-red-500/40 text-red-300 hover:bg-red-500/15"
              >
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : (
          <CurrentMonthFeeCard
            invoice={currentInvoice}
            linkedPayment={currentInvoicePayment}
            settings={settings}
            onViewReceipt={openReceiptPreview}
            onDownloadInvoice={downloadReceiptFor}
          />
        )}

        {/* 4. Invoice History & Receipts */}
        <InvoiceHistorySection
          activeView={historyView}
          onViewChange={setHistoryView}
          currentInvoiceId={currentInvoice?._id ?? null}
          fees={fees}
          feeTotal={feeTotal}
          feePage={feePage}
          feeTotalPages={feeTotalPages}
          feeStatus={feeStatus}
          feeSearch={feeSearchInput}
          feesLoading={feesQuery.isLoading}
          feesFetching={feesQuery.isFetching}
          feesError={feesQuery.isError}
          onFeeStatusChange={(status) => {
            setFeeStatus(status);
            setFeePage(1);
          }}
          onFeeSearchChange={setFeeSearchInput}
          onFeePageChange={setFeePage}
          onRetryFees={() => void feesQuery.refetch()}
          payments={payments}
          payTotal={payTotal}
          payPage={payPage}
          payTotalPages={payTotalPages}
          payMode={payMode}
          paySearch={paySearchInput}
          paymentsLoading={paymentsQuery.isLoading}
          paymentsFetching={paymentsQuery.isFetching}
          paymentsError={paymentsQuery.isError}
          onPayModeChange={(mode) => {
            setPayMode(mode);
            setPayPage(1);
          }}
          onPaySearchChange={setPaySearchInput}
          onPayPageChange={setPayPage}
          onRetryPayments={() => void paymentsQuery.refetch()}
          onViewReceipt={openReceiptPreview}
          onDownloadReceipt={downloadReceiptFor}
        />

        {/* 5. Security Deposit (Separate Refundable Liability Section) */}
        {summaryQuery.isLoading ? (
          <SecurityDepositSkeleton />
        ) : summaryQuery.isError || !summary ? null : (
          <SecurityDepositCard
            requiredAmount={summary.securityDepositRequired}
            paidAmount={summary.securityDepositPaid}
            remainingBalance={summary.securityDepositBalance}
            inlineDepositPaid={summary.inlineDepositPaid}
            deposits={deposits}
            studentUsername={student?.username ?? null}
            onDownloadDepositPdf={downloadDepositFor}
            onPrintDeposit={printDepositFor}
          />
        )}

        {/* Subtle reassurance footer */}
        <p className="text-center text-[11px] text-muted-foreground pt-2 pb-4">
          Your financial data is securely encrypted. Managed by Hosteliq.
        </p>
      </div>

      {/* Authoritative Receipt Modal (Print & PDF Download) */}
      <Suspense fallback={null}>
        {showReceiptModal && previewReceiptNo && (
          <HostelFeeReceiptModal
            open={showReceiptModal}
            onOpenChange={(open) => {
              setShowReceiptModal(open);
              if (!open) setPreviewReceiptNo(null);
            }}
            receiptNo={previewReceiptNo}
          />
        )}
      </Suspense>
    </DashboardLayout>
  );
}
