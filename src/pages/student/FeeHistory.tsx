import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { feeService, StudentFeeItem, StudentPaymentItem } from '@/services/api/fee.service';
import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  IndianRupee,
  Check,
  AlertCircle,
  Download,
  Receipt,
  Eye,
  Printer,
  FileText,
  Clock,
  Shield,
  Layers,
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { formatDateDMY } from '@/utils/dateUtils';
import type { ReceiptData, SecurityDepositReceiptData } from '@/lib/receiptPdf';

const HostelFeeReceiptModal = lazy(() =>
  import('@/components/receipts/HostelFeeReceiptModal').then((m) => ({
    default: m.HostelFeeReceiptModal,
  }))
);

interface SecurityDepositRecord {
  id: string;
  receipt_no: string | null;
  amount: number;
  paid_amount: number;
  payment_mode: 'cash' | 'upi' | 'bank' | null;
  status: 'pending' | 'collected' | 'held' | 'refunded' | 'forfeited';
  collected_date: string | null;
  admin_name: string | null;
  notes: string | null;
}

const PAGE_LIMIT = 10;

export default function FeeHistory() {
  const { user, loading: authLoading, isAdmin } = useAuth();
  const navigate = useNavigate();

  // Invoices filters & pagination
  const [feePage, setFeePage] = useState(1);
  const [feeStatus, setFeeStatus] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');
  const [feeSearchInput, setFeeSearchInput] = useState('');
  const [debouncedFeeSearch, setDebouncedFeeSearch] = useState('');

  // Payments filters & pagination
  const [payPage, setPayPage] = useState(1);
  const [payMode, setPayMode] = useState<'all' | 'cash' | 'upi' | 'bank'>('all');
  const [paySearchInput, setPaySearchInput] = useState('');
  const [debouncedPaySearch, setDebouncedPaySearch] = useState('');

  // Receipt modal state
  const [previewReceiptNo, setPreviewReceiptNo] = useState<string | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate('/login');
    if (!authLoading && isAdmin) navigate('/admin/dashboard');
  }, [user, authLoading, isAdmin, navigate]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedFeeSearch(feeSearchInput.trim());
      setFeePage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [feeSearchInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPaySearch(paySearchInput.trim());
      setPayPage(1);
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
  const hasLateFeeNotice = summaryQuery.data?.hasLateFeeNotice ?? false;

  const deposits: SecurityDepositRecord[] = useMemo(
    () =>
      (summaryQuery.data?.deposits ?? []).map((d) => ({
        id: d._id,
        receipt_no: d.receiptNo || null,
        amount: Number(d.amount) || 0,
        paid_amount: Number(d.paidAmount) || 0,
        payment_mode: d.paymentMode || 'cash',
        status: d.status || 'pending',
        collected_date: d.collectedDate || null,
        admin_name: d.adminName || null,
        notes: d.notes || null,
      })),
    [summaryQuery.data?.deposits]
  );

  const fees: StudentFeeItem[] = feesQuery.data?.data ?? [];
  const feeTotalPages = Math.max(feesQuery.data?.totalPages ?? 1, 1);
  const feeTotal = feesQuery.data?.total ?? 0;

  const payments: StudentPaymentItem[] = paymentsQuery.data?.data ?? [];
  const payTotalPages = Math.max(paymentsQuery.data?.totalPages ?? 1, 1);
  const payTotal = paymentsQuery.data?.total ?? 0;

  const buildFeeReceiptData = (p: StudentPaymentItem): ReceiptData | null => {
    if (!student) return null;
    return {
      receipt_no: p.receiptNo,
      payment_date: p.paymentDate,
      student_name: student.name,
      username: student.username,
      room_no: student.roomNo,
      hostel: student.hostel,
      month: p.month,
      monthly_fee: p.amount,
      late_fee: p.lateFee,
      discount: p.discount,
      security_deposit: p.securityDeposit,
      amount_paid: Number(p.amount) + Number(p.securityDeposit || 0),
      payment_mode: p.paymentMode,
      admin_name: p.adminName,
      notes: p.notes,
    };
  };

  const buildDepositReceiptData = (d: SecurityDepositRecord): SecurityDepositReceiptData | null => {
    if (!student) return null;
    return {
      receipt_no: d.receipt_no || `SD-${student.username}`,
      payment_date: d.collected_date || new Date().toISOString(),
      student_name: student.name,
      username: student.username,
      student_code: student.studentCode,
      room_no: student.roomNo,
      hostel: student.hostel,
      deposit_amount: d.paid_amount || d.amount,
      total_required: d.amount,
      previously_paid: 0,
      remaining_balance: Math.max(0, d.amount - (d.paid_amount || d.amount)),
      payment_mode: (d.payment_mode || 'cash').toUpperCase(),
      admin_name: d.admin_name,
      notes: d.notes,
    };
  };

  const downloadFor = async (p: StudentPaymentItem) => {
    if (p.receiptUrl) {
      window.open(p.receiptUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const receiptData = buildFeeReceiptData(p);
    if (!receiptData) return;
    try {
      const { downloadReceipt } = await import('@/lib/receiptPdf');
      await downloadReceipt(receiptData);
    } catch (err) {
      console.error('Failed to download receipt PDF:', err);
      toast.error('Failed to generate receipt PDF');
    }
  };

  const printFor = async (p: StudentPaymentItem) => {
    const receiptData = buildFeeReceiptData(p);
    if (!receiptData) return;
    try {
      const { printFeeReceipt } = await import('@/lib/receiptPdf');
      await printFeeReceipt(receiptData);
    } catch (err) {
      console.error('Failed to print fee receipt:', err);
      toast.error('Failed to prepare receipt for printing');
    }
  };

  const downloadDepositFor = async (d: SecurityDepositRecord) => {
    const rec = buildDepositReceiptData(d);
    if (!rec) return;
    try {
      const { downloadSecurityDepositReceipt } = await import('@/lib/receiptPdf');
      await downloadSecurityDepositReceipt(rec);
    } catch (err) {
      console.error('Failed to download security deposit PDF:', err);
      toast.error('Failed to generate security deposit PDF');
    }
  };

  const printDepositFor = async (d: SecurityDepositRecord) => {
    const rec = buildDepositReceiptData(d);
    if (!rec) return;
    try {
      const { printSecurityDepositReceipt } = await import('@/lib/receiptPdf');
      await printSecurityDepositReceipt(rec);
    } catch (err) {
      console.error('Failed to print deposit receipt:', err);
      toast.error('Failed to print security deposit receipt');
    }
  };

  const handleDownloadCombinedStatement = async () => {
    if (!student) return;
    try {
      toast.info('Generating official payment history statement...');
      const [allPaymentsRes, { downloadHistoryReceipt }] = await Promise.all([
        feeService.getMyPayments({ page: 1, limit: 100 }),
        import('@/lib/receiptPdf'),
      ]);
      const fullPayments = allPaymentsRes.data ?? payments;
      const historyData = {
        student_name: student.name,
        username: student.username,
        room_no: student.roomNo,
        hostel: student.hostel,
        payments: fullPayments.map((p) => ({
          payment_date: p.paymentDate,
          month: p.month,
          amount: Number(p.amount) + Number(p.securityDeposit || 0),
          payment_mode: p.paymentMode,
          receipt_no: p.receiptNo,
        })),
      };
      await downloadHistoryReceipt(historyData);
      toast.success('Official financial statement downloaded');
    } catch (err) {
      console.error(err);
      toast.error('Failed to download combined statement');
    }
  };

  if (authLoading) {
    return (
      <DashboardLayout title="My Fees" isAdmin={false}>
        <div className="py-8">
          <InlineSkeletonList rows={5} />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="My Fees" isAdmin={false}>
      <div className="space-y-6 animate-fade-in">
        {/* Header Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border p-4 rounded-xl shadow-xs">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              Resident Financial Overview
            </h2>
            <p className="text-xs text-muted-foreground">
              Authoritative statement distinguishing operating rent from refundable liability deposits.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleDownloadCombinedStatement}
            disabled={!student}
            className="gap-2 text-xs h-9 border-primary/30 hover:bg-primary/10 text-primary"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Combined Statement</span>
          </Button>
        </div>

        {/* Summary Error Banner */}
        {summaryQuery.isError && (
          <Card className="border-destructive/30 bg-destructive/5">
            <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-destructive">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Could not load your financial summary. Please retry.</span>
              </div>
              <Button size="sm" variant="outline" onClick={() => summaryQuery.refetch()} className="gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Section 1: Hostel Rent & Operating Fees */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground uppercase tracking-wider">
            <IndianRupee className="w-3.5 h-3.5 text-primary" />
            <span>1. Monthly Hostel Fees (Operating Account)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card className="bg-card border-border">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-primary/10">
                    <FileText className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Total Invoiced Fees</p>
                    {summaryQuery.isLoading ? (
                      <Skeleton className="h-7 w-24 mt-1" />
                    ) : (
                      <p className="text-xl font-bold text-foreground">
                        ₹{(summary?.totalHostelFeesBilled ?? 0).toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-emerald-500/10">
                    <Check className="w-5 h-5 text-emerald-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Hostel Fees Paid</p>
                    {summaryQuery.isLoading ? (
                      <Skeleton className="h-7 w-24 mt-1" />
                    ) : (
                      <p className="text-xl font-bold text-emerald-600">
                        ₹{(summary?.hostelFeesPaid ?? 0).toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-destructive/10">
                    <AlertCircle className="w-5 h-5 text-destructive" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Hostel Fees Outstanding</p>
                    {summaryQuery.isLoading ? (
                      <Skeleton className="h-7 w-24 mt-1" />
                    ) : (
                      <p className="text-xl font-bold text-destructive">
                        ₹{(summary?.hostelFeesOutstanding ?? 0).toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Section 2: Security Deposit (Refundable Liability) */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground uppercase tracking-wider">
            <Shield className="w-3.5 h-3.5 text-teal-500" />
            <span>2. One-Time Security Deposit (Refundable Liability Account)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card className="bg-card border-teal-500/20 bg-teal-500/5">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-teal-500/10">
                    <Shield className="w-5 h-5 text-teal-600" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Deposit Required</p>
                    {summaryQuery.isLoading ? (
                      <Skeleton className="h-7 w-24 mt-1" />
                    ) : (
                      <p className="text-xl font-bold text-foreground">
                        ₹{(summary?.securityDepositRequired ?? 0).toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-teal-500/20 bg-teal-500/5">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-emerald-500/10">
                    <Check className="w-5 h-5 text-emerald-600" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Security Deposit Paid</p>
                    {summaryQuery.isLoading ? (
                      <Skeleton className="h-7 w-24 mt-1" />
                    ) : (
                      <p className="text-xl font-bold text-emerald-600">
                        ₹{(summary?.securityDepositPaid ?? 0).toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-teal-500/20 bg-teal-500/5">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-amber-500/10">
                    <Clock className="w-5 h-5 text-amber-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Deposit Remaining Balance</p>
                    {summaryQuery.isLoading ? (
                      <Skeleton className="h-7 w-24 mt-1" />
                    ) : (
                      <p className="text-xl font-bold text-amber-600">
                        ₹{(summary?.securityDepositBalance ?? 0).toLocaleString('en-IN')}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Section 3: Overall Total Collected Banner */}
        <div className="bg-secondary/40 border border-border/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <span className="font-semibold text-foreground text-sm">Overall Amount Collected to Date:</span>
            <div className="text-muted-foreground">
              {summaryQuery.isLoading ? (
                <Skeleton className="h-4 w-72 mt-1" />
              ) : (
                <>
                  Comprises{' '}
                  <strong className="text-foreground">
                    ₹{(summary?.hostelFeesPaid ?? 0).toLocaleString('en-IN')}
                  </strong>{' '}
                  in monthly fees and{' '}
                  <strong className="text-foreground">
                    ₹{(summary?.securityDepositPaid ?? 0).toLocaleString('en-IN')}
                  </strong>{' '}
                  in refundable deposits.
                </>
              )}
            </div>
          </div>
          <div className="text-right">
            <span className="text-xs text-muted-foreground block">Verified Total</span>
            {summaryQuery.isLoading ? (
              <Skeleton className="h-7 w-28 ml-auto mt-1" />
            ) : (
              <span className="text-xl font-black font-mono text-purple-700 dark:text-purple-400">
                ₹{(summary?.overallAmountCollected ?? 0).toLocaleString('en-IN')}
              </span>
            )}
          </div>
        </div>

        {/* Monthly Fee Invoices Table */}
        <Card className="bg-card border-border">
          <CardHeader className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-foreground flex items-center gap-2">
                <IndianRupee className="w-5 h-5 text-primary" />
                Monthly Fee Invoices & Status
                {feeTotal > 0 && (
                  <Badge variant="secondary" className="text-xs font-normal">
                    {feeTotal}
                  </Badge>
                )}
              </CardTitle>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={feeSearchInput}
                    onChange={(e) => setFeeSearchInput(e.target.value)}
                    placeholder="Search month or receipt..."
                    className="h-8 pl-8 text-xs w-full sm:w-48"
                  />
                </div>
                <Select
                  value={feeStatus}
                  onValueChange={(val: 'all' | 'paid' | 'partial' | 'unpaid') => {
                    setFeeStatus(val);
                    setFeePage(1);
                  }}
                >
                  <SelectTrigger className="h-8 text-xs w-full sm:w-32">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="partial">Partial</SelectItem>
                    <SelectItem value="unpaid">Unpaid</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {feesQuery.isLoading ? (
              <InlineSkeletonList rows={4} />
            ) : feesQuery.isError ? (
              <div className="text-center py-6 text-sm text-destructive space-y-2">
                <p>Failed to load fee invoices.</p>
                <Button size="sm" variant="outline" onClick={() => feesQuery.refetch()}>
                  Retry
                </Button>
              </div>
            ) : fees.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No fee records found</div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Month</TableHead>
                        <TableHead>Base Fee</TableHead>
                        <TableHead>Late Surcharge</TableHead>
                        <TableHead>Discount</TableHead>
                        <TableHead>Amount Paid</TableHead>
                        <TableHead>Due Balance</TableHead>
                        <TableHead>Due Date</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fees.map((f) => {
                        const bal = Math.max(
                          0,
                          Number(f.amount || 0) +
                            Number(f.lateFee || 0) -
                            Number(f.discount || 0) -
                            Number(f.paidAmount || 0)
                        );
                        return (
                          <TableRow key={f._id}>
                            <TableCell className="text-foreground font-medium">{f.month}</TableCell>
                            <TableCell className="text-foreground">₹{Number(f.amount || 0).toLocaleString('en-IN')}</TableCell>
                            <TableCell className="text-foreground">₹{Number(f.lateFee || 0).toLocaleString('en-IN')}</TableCell>
                            <TableCell className="text-foreground">₹{Number(f.discount || 0).toLocaleString('en-IN')}</TableCell>
                            <TableCell className="text-foreground">₹{Number(f.paidAmount || 0).toLocaleString('en-IN')}</TableCell>
                            <TableCell className="text-foreground font-bold">₹{bal.toLocaleString('en-IN')}</TableCell>
                            <TableCell className="text-foreground text-xs">
                              {formatDateDMY(f.dueDate, '-')}
                            </TableCell>
                            <TableCell>
                              {f.status === 'paid' ? (
                                <Badge className="bg-green-500/20 text-green-500 border-green-500/30">Paid</Badge>
                              ) : f.status === 'partial' ? (
                                <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/30">Partial</Badge>
                              ) : (
                                <Badge variant="destructive">Unpaid</Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {f.status !== 'paid' && bal > 0 ? (
                                <Badge
                                  variant="outline"
                                  className="text-amber-500 border-amber-500/30 bg-amber-500/10 text-xs font-medium"
                                >
                                  Pending Offline
                                </Badge>
                              ) : (
                                <span className="text-xs text-muted-foreground font-medium flex items-center justify-end gap-1">
                                  <Check className="w-3.5 h-3.5 text-green-500" /> Settled
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {feeTotalPages > 1 && (
                  <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                    <span>
                      Page {feePage} of {feeTotalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        disabled={feePage <= 1 || feesQuery.isFetching}
                        onClick={() => setFeePage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        disabled={feePage >= feeTotalPages || feesQuery.isFetching}
                        onClick={() => setFeePage((p) => Math.min(feeTotalPages, p + 1))}
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Late Fee Notice */}
        {(hasLateFeeNotice || fees.some((f) => f.status !== 'paid' && f.dueDate)) && (
          <div className="bg-primary/5 border border-primary/20 rounded-lg p-4 text-sm text-foreground/80 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-primary mb-1">Important Note About Late Fees</p>
              <p>
                You are granted a <strong>{settings.gracePeriodDays}-day grace period</strong> after your fee due date.
                If the fee is not paid by the end of this grace period, a late fee of{' '}
                <strong>₹{settings.lateFeePerDay} per day</strong> will be dynamically applied to your pending balance starting from the following day.
              </p>
            </div>
          </div>
        )}

        {/* Official Fee Receipts Table */}
        <Card className="bg-card border-border">
          <CardHeader className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-foreground flex items-center gap-2">
                <Receipt className="w-5 h-5 text-purple-600" />
                Monthly Hostel Fee Payment Receipts
                {payTotal > 0 && (
                  <Badge variant="secondary" className="text-xs font-normal">
                    {payTotal}
                  </Badge>
                )}
              </CardTitle>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={paySearchInput}
                    onChange={(e) => setPaySearchInput(e.target.value)}
                    placeholder="Search receipt # or month..."
                    className="h-8 pl-8 text-xs w-full sm:w-52"
                  />
                </div>
                <Select
                  value={payMode}
                  onValueChange={(val: 'all' | 'cash' | 'upi' | 'bank') => {
                    setPayMode(val);
                    setPayPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 text-xs w-full sm:w-32">
                    <SelectValue placeholder="Mode" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Modes</SelectItem>
                    <SelectItem value="upi">UPI</SelectItem>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {paymentsQuery.isLoading ? (
              <InlineSkeletonList rows={4} />
            ) : paymentsQuery.isError ? (
              <div className="text-center py-6 text-sm text-destructive space-y-2">
                <p>Failed to load payment receipts.</p>
                <Button size="sm" variant="outline" onClick={() => paymentsQuery.refetch()}>
                  Retry
                </Button>
              </div>
            ) : payments.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No payments recorded yet</div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Payment Date</TableHead>
                        <TableHead>Receipt No</TableHead>
                        <TableHead>Fee Month</TableHead>
                        <TableHead>Amount Paid</TableHead>
                        <TableHead>Payment Mode</TableHead>
                        <TableHead className="text-right">Receipt Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {payments.map((p) => (
                        <TableRow key={p._id}>
                          <TableCell className="text-foreground">{formatDateDMY(p.paymentDate, '-')}</TableCell>
                          <TableCell className="text-foreground font-mono text-xs font-semibold">{p.receiptNo}</TableCell>
                          <TableCell className="text-foreground">{p.month}</TableCell>
                          <TableCell className="text-foreground font-bold font-mono">
                            ₹{Number(p.amount || 0).toLocaleString('en-IN')}
                          </TableCell>
                          <TableCell className="text-foreground uppercase text-xs font-mono">{p.paymentMode}</TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2.5 text-xs gap-1 hover:bg-purple-500/10 hover:text-purple-600 hover:border-purple-300"
                                onClick={() => {
                                  setPreviewReceiptNo(p.receiptNo);
                                  setShowReceiptModal(true);
                                }}
                                title="Preview Official Receipt"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs gap-1"
                                onClick={() => downloadFor(p)}
                                title="Download PDF Receipt"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">PDF</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0"
                                onClick={() => printFor(p)}
                                title="Print Receipt"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {payTotalPages > 1 && (
                  <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                    <span>
                      Page {payPage} of {payTotalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        disabled={payPage <= 1 || paymentsQuery.isFetching}
                        onClick={() => setPayPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        disabled={payPage >= payTotalPages || paymentsQuery.isFetching}
                        onClick={() => setPayPage((p) => Math.min(payTotalPages, p + 1))}
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Security Deposit Ledger & Receipts Table */}
        <Card className="bg-card border-teal-500/20">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-foreground flex items-center gap-2">
                <Shield className="w-5 h-5 text-teal-600" />
                Security Deposit Statements & Receipts
              </CardTitle>
              <Badge variant="outline" className="border-teal-500/30 text-teal-700 bg-teal-500/10 text-xs font-medium">
                Refundable Liability
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {summaryQuery.isLoading ? (
              <InlineSkeletonList rows={2} />
            ) : deposits.length === 0 && (summary?.inlineDepositPaid ?? 0) === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>No separate security deposit records recorded.</p>
                <p className="text-xs pt-1">
                  Required refundable deposit: ₹{(summary?.securityDepositRequired ?? 0).toLocaleString('en-IN')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Collection Date</TableHead>
                      <TableHead>Deposit Receipt No</TableHead>
                      <TableHead>Required Amount</TableHead>
                      <TableHead>Paid Amount</TableHead>
                      <TableHead>Mode</TableHead>
                      <TableHead>Deposit Status</TableHead>
                      <TableHead className="text-right">Deposit Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {deposits.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="text-foreground">
                          {d.collected_date ? formatDateDMY(d.collected_date, 'Pending') : 'Pending'}
                        </TableCell>
                        <TableCell className="text-foreground font-mono text-xs font-semibold">
                          {d.receipt_no || `SD-${student?.username || 'DEP'}`}
                        </TableCell>
                        <TableCell className="text-foreground">₹{d.amount.toLocaleString('en-IN')}</TableCell>
                        <TableCell className="text-foreground font-bold font-mono text-teal-700">
                          ₹{(d.status === 'collected' ? d.amount : d.paid_amount).toLocaleString('en-IN')}
                        </TableCell>
                        <TableCell className="text-foreground uppercase text-xs font-mono">
                          {d.payment_mode || 'CASH'}
                        </TableCell>
                        <TableCell>
                          {d.status === 'collected' ? (
                            <Badge className="bg-emerald-500/20 text-emerald-600 border-emerald-500/30">
                              Fully Settled
                            </Badge>
                          ) : d.status === 'pending' ? (
                            <Badge variant="destructive">Pending</Badge>
                          ) : (
                            <Badge className="bg-amber-500/20 text-amber-600 border-amber-500/30">
                              Partially Paid
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs gap-1 border-teal-300 hover:bg-teal-500/10 text-teal-700"
                              onClick={() => downloadDepositFor(d)}
                              title="Download Security Deposit Receipt"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Deposit PDF</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-teal-700"
                              onClick={() => printDepositFor(d)}
                              title="Print Deposit Receipt"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {showReceiptModal && (
        <Suspense fallback={null}>
          <HostelFeeReceiptModal
            open={showReceiptModal}
            onOpenChange={setShowReceiptModal}
            receiptNo={previewReceiptNo}
          />
        </Suspense>
      )}
    </DashboardLayout>
  );
}
