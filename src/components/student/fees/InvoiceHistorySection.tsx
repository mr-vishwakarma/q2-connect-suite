import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Printer,
  Receipt,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { formatDateDMY } from '@/utils/dateUtils';
import type { StudentFeeItem, StudentPaymentItem } from '@/services/api/fee.service';
import {
  findPaymentForInvoice,
  formatINR,
  formatInvoiceRef,
  formatMonthLabel,
  formatPaymentMode,
  getFeeStatusMeta,
  getInvoiceBalance,
  getInvoiceTotal,
  isInvoiceOverdue,
} from './feeStatus';
import { InvoiceListSkeleton } from './FeesSkeletons';

export type FeeStatusFilter = 'all' | 'unpaid' | 'paid' | 'partial';
export type PaymentModeFilter = 'all' | 'upi' | 'cash' | 'bank' | 'online';

export interface InvoiceHistorySectionProps {
  activeView: 'invoices' | 'receipts';
  onViewChange: (view: 'invoices' | 'receipts') => void;
  currentInvoiceId: string | null;

  // Invoices
  fees: StudentFeeItem[];
  feeTotal: number;
  feePage: number;
  feeTotalPages: number;
  feeStatus: FeeStatusFilter;
  feeSearch: string;
  feesLoading: boolean;
  feesFetching: boolean;
  feesError: boolean;
  onFeeStatusChange: (status: FeeStatusFilter) => void;
  onFeeSearchChange: (val: string) => void;
  onFeePageChange: (page: number) => void;
  onRetryFees: () => void;

  // Payments / Receipts
  payments: StudentPaymentItem[];
  payTotal: number;
  payPage: number;
  payTotalPages: number;
  payMode: PaymentModeFilter;
  paySearch: string;
  paymentsLoading: boolean;
  paymentsFetching: boolean;
  paymentsError: boolean;
  onPayModeChange: (mode: PaymentModeFilter) => void;
  onPaySearchChange: (val: string) => void;
  onPayPageChange: (page: number) => void;
  onRetryPayments: () => void;

  // Actions
  onViewReceipt: (receiptNo: string) => void;
  onDownloadReceipt: (payment: StudentPaymentItem) => void;
}

const FEE_FILTER_OPTIONS: ReadonlyArray<{ value: FeeStatusFilter; label: string }> = [
  { value: 'all', label: 'All Invoices' },
  { value: 'unpaid', label: 'Outstanding' },
  { value: 'paid', label: 'Paid' },
  { value: 'partial', label: 'Partially Paid' },
];

const MODE_FILTER_OPTIONS: ReadonlyArray<{ value: PaymentModeFilter; label: string }> = [
  { value: 'all', label: 'All Modes' },
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'online', label: 'Online' },
];

export function InvoiceHistorySection({
  activeView,
  onViewChange,
  currentInvoiceId,
  fees,
  feeTotal,
  feePage,
  feeTotalPages,
  feeStatus,
  feeSearch,
  feesLoading,
  feesFetching,
  feesError,
  onFeeStatusChange,
  onFeeSearchChange,
  onFeePageChange,
  onRetryFees,
  payments,
  payTotal,
  payPage,
  payTotalPages,
  payMode,
  paySearch,
  paymentsLoading,
  paymentsFetching,
  paymentsError,
  onPayModeChange,
  onPaySearchChange,
  onPayPageChange,
  onRetryPayments,
  onViewReceipt,
  onDownloadReceipt,
}: InvoiceHistorySectionProps) {
  const hasFeeFilters = feeStatus !== 'all' || feeSearch.trim().length > 0;
  const hasPayFilters = payMode !== 'all' || paySearch.trim().length > 0;

  return (
    <section aria-labelledby="invoice-history-heading" className="space-y-3">
      {/* Header row + Invoices/Receipts switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h2
              id="invoice-history-heading"
              className="text-base sm:text-lg font-semibold tracking-tight text-foreground"
            >
              Invoice History
            </h2>
            <Badge
              variant="secondary"
              className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
            >
              {activeView === 'invoices' ? feeTotal : payTotal}
            </Badge>
            {(activeView === 'invoices' ? feesFetching && !feesLoading : paymentsFetching && !paymentsLoading) && (
              <RefreshCw className="w-3.5 h-3.5 text-muted-foreground animate-spin" aria-hidden="true" />
            )}
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            All issued invoices and statements
          </p>
        </div>

        {/* Compact Invoices vs Receipts toggle */}
        <div
          role="tablist"
          aria-label="History view switch"
          className="inline-flex self-start sm:self-auto rounded-lg border border-border bg-secondary/60 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'invoices'}
            onClick={() => onViewChange('invoices')}
            className={cn(
              'min-h-[36px] sm:min-h-[32px] px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeView === 'invoices'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Invoices
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'receipts'}
            onClick={() => onViewChange('receipts')}
            className={cn(
              'min-h-[36px] sm:min-h-[32px] px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeView === 'receipts'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Receipts
          </button>
        </div>
      </div>

      {activeView === 'invoices' ? (
        <div className="space-y-3">
          {/* Segmented filter pills (scrollable inside control only, never page!) + search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
            <div
              role="group"
              aria-label="Filter invoices by payment status"
              className="w-full sm:w-auto max-w-full min-w-0 overflow-x-auto pb-0.5"
            >
              <div className="inline-flex flex-nowrap items-center gap-1 rounded-xl border border-border/80 bg-[#0d0c11] p-1">
                {FEE_FILTER_OPTIONS.map((opt) => {
                  const active = feeStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onFeeStatusChange(opt.value)}
                      className={cn(
                        'min-h-[40px] sm:min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground hover:bg-secondary/70'
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative w-full sm:w-56 shrink-0">
              <Search
                className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <Input
                value={feeSearch}
                onChange={(e) => onFeeSearchChange(e.target.value)}
                placeholder="Search month or invoice..."
                aria-label="Search invoices by month or receipt number"
                className="h-10 sm:h-9 pl-8 text-xs bg-[#0d0c11] border-border"
              />
            </div>
          </div>

          {feesError ? (
            <Card role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10">
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs sm:text-sm text-foreground">
                    Unable to load invoice history right now.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onRetryFees}
                  className="min-h-[44px] sm:min-h-8 border-red-500/40 text-red-300 hover:bg-red-500/15"
                >
                  Retry
                </Button>
              </CardContent>
            </Card>
          ) : feesLoading ? (
            <InvoiceListSkeleton rows={3} />
          ) : fees.length === 0 ? (
            <Card className="rounded-xl border border-border bg-[#0d0c11]">
              <CardContent className="p-8 flex flex-col items-center justify-center text-center gap-2">
                <span className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                  <FileText className="w-5 h-5" aria-hidden="true" />
                </span>
                <p className="text-sm font-medium text-foreground">
                  {hasFeeFilters ? 'No invoices match your filter' : 'No invoices available yet'}
                </p>
                <p className="text-xs text-muted-foreground max-w-xs">
                  {hasFeeFilters
                    ? 'Try switching status tabs or clearing your search query.'
                    : 'Issued monthly hostel fee invoices will appear here.'}
                </p>
                {hasFeeFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onFeeStatusChange('all');
                      onFeeSearchChange('');
                    }}
                    className="mt-2 min-h-[40px] sm:min-h-8"
                  >
                    Clear Filters
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className={cn('space-y-3', feesFetching && 'opacity-70 transition-opacity')}>
              {/* Mobile & Tablet compact cards */}
              <div className="lg:hidden space-y-2.5">
                {fees.map((fee) => {
                  const isCurrent = currentInvoiceId === fee._id;
                  const overdue = isInvoiceOverdue(fee);
                  const meta = getFeeStatusMeta(fee.status, overdue);
                  const total = getInvoiceTotal(fee);
                  const paid = Number(fee.paidAmount ?? 0);
                  const balance = getInvoiceBalance(fee);
                  const invRef = formatInvoiceRef(fee);
                  const linkedPay = findPaymentForInvoice(fee, payments);
                  const receiptNo = linkedPay?.receiptNo || fee.receiptNo || null;

                  // Compact single-row history entry for the current month (avoids duplicating the hero card!)
                  if (isCurrent) {
                    return (
                      <Card
                        key={fee._id}
                        data-testid={`invoice-row-current-${fee._id}`}
                        className="rounded-xl border border-primary/30 border-l-2 border-l-primary bg-primary/[0.04]"
                      >
                        <CardContent className="px-3.5 py-3 flex items-center justify-between gap-2.5 min-w-0">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-foreground truncate">
                                {formatMonthLabel(fee.month)}
                              </span>
                              <Badge
                                variant="outline"
                                className="rounded-full px-1.5 py-0 text-[10px] font-medium bg-primary/15 text-purple-300 border-primary/35"
                              >
                                Shown above
                              </Badge>
                            </div>
                            <p className="text-[11px] text-muted-foreground tabular-nums truncate">
                              #{invRef} · ₹{formatINR(total)}
                              {balance > 0 ? ` · Due ₹${formatINR(balance)}` : ' · Balance ₹0'}
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold border whitespace-nowrap',
                              meta.badgeClass
                            )}
                          >
                            {meta.compactLabel}
                          </Badge>
                        </CardContent>
                      </Card>
                    );
                  }

                  return (
                    <Card
                      key={fee._id}
                      className="rounded-xl border border-border/90 bg-[#0d0c11] shadow-card"
                    >
                      <CardContent className="p-3.5 sm:p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <h3 className="text-sm font-semibold text-foreground">
                              {formatMonthLabel(fee.month)}
                            </h3>
                            <p
                              title={invRef}
                              className="text-[11px] font-mono text-muted-foreground tabular-nums break-all sm:truncate"
                            >
                              #{invRef}
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border whitespace-nowrap',
                              meta.badgeClass
                            )}
                          >
                            {meta.compactLabel}
                          </Badge>
                        </div>

                        <div className="space-y-1 text-xs">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-muted-foreground">Due Date</span>
                            <span className="text-foreground font-medium tabular-nums">
                              {fee.dueDate ? formatDateDMY(fee.dueDate, '—') : '—'}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-muted-foreground tabular-nums">
                              ₹{formatINR(total)} · Paid: ₹{formatINR(paid)}
                            </span>
                            <span
                              className={cn(
                                'font-semibold tabular-nums shrink-0',
                                balance > 0 ? 'text-red-400' : 'text-foreground'
                              )}
                            >
                              Bal: ₹{formatINR(balance)}
                            </span>
                          </div>
                        </div>

                        {receiptNo && (
                          <div className="flex flex-col gap-2 pt-2 border-t border-border/60">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => onViewReceipt(receiptNo)}
                              className="w-full min-h-[44px] border-border bg-secondary/60 hover:bg-secondary text-foreground text-xs font-medium gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>View Receipt</span>
                            </Button>
                            {linkedPay && (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => onDownloadReceipt(linkedPay)}
                                className="w-full min-h-[44px] border-primary/35 bg-primary/10 hover:bg-primary/20 text-purple-200 text-xs font-medium gap-1.5"
                              >
                                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Download PDF</span>
                              </Button>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {/* Desktop structured table */}
              <Card className="hidden lg:block rounded-xl border border-border/90 bg-[#0d0c11] overflow-hidden">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-border hover:bg-transparent">
                        <TableHead className="text-xs">Billing Period</TableHead>
                        <TableHead className="text-xs">Invoice #</TableHead>
                        <TableHead className="text-xs">Due Date</TableHead>
                        <TableHead className="text-xs text-right">Total</TableHead>
                        <TableHead className="text-xs text-right">Paid</TableHead>
                        <TableHead className="text-xs text-right">Balance</TableHead>
                        <TableHead className="text-xs">Status</TableHead>
                        <TableHead className="text-xs text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fees.map((fee) => {
                        const isCurrent = currentInvoiceId === fee._id;
                        const overdue = isInvoiceOverdue(fee);
                        const meta = getFeeStatusMeta(fee.status, overdue);
                        const total = getInvoiceTotal(fee);
                        const paid = Number(fee.paidAmount ?? 0);
                        const balance = getInvoiceBalance(fee);
                        const invRef = formatInvoiceRef(fee);
                        const linkedPay = findPaymentForInvoice(fee, payments);
                        const receiptNo = linkedPay?.receiptNo || fee.receiptNo || null;

                        return (
                          <TableRow
                            key={fee._id}
                            className={cn(
                              'border-border/70',
                              isCurrent && 'bg-primary/[0.05] shadow-[inset_2px_0_0_hsl(var(--primary))]'
                            )}
                          >
                            <TableCell className="font-medium text-foreground whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span>{formatMonthLabel(fee.month)}</span>
                                {isCurrent && (
                                  <Badge
                                    variant="outline"
                                    className="rounded-full px-1.5 py-0 text-[10px] bg-primary/15 text-purple-300 border-primary/35"
                                  >
                                    Current
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                              #{invRef}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                              {fee.dueDate ? formatDateDMY(fee.dueDate, '—') : '—'}
                            </TableCell>
                            <TableCell className="text-right text-sm tabular-nums text-foreground">
                              ₹{formatINR(total)}
                            </TableCell>
                            <TableCell className="text-right text-sm tabular-nums text-emerald-400">
                              ₹{formatINR(paid)}
                            </TableCell>
                            <TableCell
                              className={cn(
                                'text-right text-sm font-semibold tabular-nums',
                                balance > 0 ? 'text-red-400' : 'text-foreground'
                              )}
                            >
                              ₹{formatINR(balance)}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={cn(
                                  'rounded-full px-2.5 py-0.5 text-[11px] font-semibold border whitespace-nowrap',
                                  meta.badgeClass
                                )}
                              >
                                {meta.compactLabel}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              {receiptNo ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => onViewReceipt(receiptNo)}
                                    aria-label={`View receipt ${receiptNo}`}
                                    className="h-8 px-2.5 text-xs gap-1"
                                  >
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>View</span>
                                  </Button>
                                  {linkedPay && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => onDownloadReceipt(linkedPay)}
                                      aria-label={`Download PDF for ${invRef}`}
                                      className="h-8 px-2.5 text-xs border-primary/35 text-purple-300 hover:bg-primary/15 gap-1"
                                    >
                                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>PDF</span>
                                    </Button>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">Pending Offline</span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </Card>

              {/* Pagination */}
              {feeTotalPages > 1 && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Page {feePage} of {feeTotalPages}
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={feePage <= 1}
                      onClick={() => onFeePageChange(Math.max(1, feePage - 1))}
                      aria-label="Previous invoices page"
                      className="min-h-[40px] min-w-[40px] sm:min-h-8 sm:min-w-8 px-2"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={feePage >= feeTotalPages}
                      onClick={() => onFeePageChange(Math.min(feeTotalPages, feePage + 1))}
                      aria-label="Next invoices page"
                      className="min-h-[40px] min-w-[40px] sm:min-h-8 sm:min-w-8 px-2"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Receipts View (individual payment transactions, including online mode) */
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
            <div
              role="group"
              aria-label="Filter receipts by payment mode"
              className="w-full sm:w-auto max-w-full min-w-0 overflow-x-auto pb-0.5"
            >
              <div className="inline-flex flex-nowrap items-center gap-1 rounded-xl border border-border/80 bg-[#0d0c11] p-1">
                {MODE_FILTER_OPTIONS.map((opt) => {
                  const active = payMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onPayModeChange(opt.value)}
                      className={cn(
                        'min-h-[40px] sm:min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground hover:bg-secondary/70'
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative w-full sm:w-56 shrink-0">
              <Search
                className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <Input
                value={paySearch}
                onChange={(e) => onPaySearchChange(e.target.value)}
                placeholder="Search receipt or month..."
                aria-label="Search payment receipts"
                className="h-10 sm:h-9 pl-8 text-xs bg-[#0d0c11] border-border"
              />
            </div>
          </div>

          {paymentsError ? (
            <Card role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10">
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs sm:text-sm text-foreground">
                    Unable to load payment receipts right now.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onRetryPayments}
                  className="min-h-[44px] sm:min-h-8 border-red-500/40 text-red-300 hover:bg-red-500/15"
                >
                  Retry
                </Button>
              </CardContent>
            </Card>
          ) : paymentsLoading ? (
            <InvoiceListSkeleton rows={3} />
          ) : payments.length === 0 ? (
            <Card className="rounded-xl border border-border bg-[#0d0c11]">
              <CardContent className="p-8 flex flex-col items-center justify-center text-center gap-2">
                <span className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                  <Receipt className="w-5 h-5" aria-hidden="true" />
                </span>
                <p className="text-sm font-medium text-foreground">
                  {hasPayFilters ? 'No receipts match your filter' : 'No payments recorded yet'}
                </p>
                {hasPayFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onPayModeChange('all');
                      onPaySearchChange('');
                    }}
                    className="mt-2 min-h-[40px] sm:min-h-8"
                  >
                    Clear Filters
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className={cn('space-y-3', paymentsFetching && 'opacity-70 transition-opacity')}>
              {/* Mobile & Tablet receipt cards */}
              <div className="lg:hidden space-y-2.5">
                {payments.map((p) => (
                  <Card key={p._id} className="rounded-xl border border-border/90 bg-[#0d0c11]">
                    <CardContent className="p-3.5 sm:p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p
                            title={p.receiptNo}
                            className="text-xs font-mono font-semibold text-foreground break-all sm:truncate"
                          >
                            {p.receiptNo}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {formatMonthLabel(p.month)} · {p.paymentDate ? formatDateDMY(p.paymentDate, '—') : '—'}
                          </p>
                        </div>
                        <Badge
                          variant="outline"
                          className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-secondary text-foreground border-border"
                        >
                          {formatPaymentMode(p.paymentMode)}
                        </Badge>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">
                          Rent Paid
                          {Number(p.securityDeposit ?? 0) > 0
                            ? ` (+ ₹${formatINR(p.securityDeposit)} deposit)`
                            : ''}
                        </span>
                        <span className="text-sm font-bold text-emerald-400 tabular-nums">
                          ₹{formatINR(p.amount)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/60">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => onViewReceipt(p.receiptNo)}
                          className="min-h-[44px] text-xs gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>View</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => onDownloadReceipt(p)}
                          className="min-h-[44px] text-xs border-primary/35 text-purple-300 hover:bg-primary/15 gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>PDF</span>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Desktop receipts table */}
              <Card className="hidden lg:block rounded-xl border border-border/90 bg-[#0d0c11] overflow-hidden">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-border hover:bg-transparent">
                        <TableHead className="text-xs">Receipt #</TableHead>
                        <TableHead className="text-xs">Billing Month</TableHead>
                        <TableHead className="text-xs">Date</TableHead>
                        <TableHead className="text-xs">Mode</TableHead>
                        <TableHead className="text-xs text-right">Rent Paid</TableHead>
                        <TableHead className="text-xs text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {payments.map((p) => (
                        <TableRow key={p._id} className="border-border/70">
                          <TableCell className="font-mono text-xs text-foreground">
                            {p.receiptNo}
                          </TableCell>
                          <TableCell className="text-sm text-foreground">
                            {formatMonthLabel(p.month)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground tabular-nums">
                            {p.paymentDate ? formatDateDMY(p.paymentDate, '—') : '—'}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="text-[10px]">
                              {formatPaymentMode(p.paymentMode)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right text-sm font-semibold text-emerald-400 tabular-nums">
                            ₹{formatINR(p.amount)}
                            {Number(p.securityDeposit ?? 0) > 0 && (
                              <span className="block text-[10px] font-normal text-teal-300">
                                + ₹{formatINR(p.securityDeposit)} deposit
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => onViewReceipt(p.receiptNo)}
                                aria-label={`View receipt ${p.receiptNo}`}
                                className="h-8 px-2 text-xs gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>View</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => onViewReceipt(p.receiptNo)}
                                aria-label={`Open receipt ${p.receiptNo} to print`}
                                className="h-8 px-2 text-xs"
                              >
                                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => onDownloadReceipt(p)}
                                aria-label={`Download PDF ${p.receiptNo}`}
                                className="h-8 px-2.5 text-xs border-primary/35 text-purple-300 hover:bg-primary/15 gap-1"
                              >
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>PDF</span>
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </Card>

              {payTotalPages > 1 && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Page {payPage} of {payTotalPages}
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={payPage <= 1}
                      onClick={() => onPayPageChange(Math.max(1, payPage - 1))}
                      aria-label="Previous receipts page"
                      className="min-h-[40px] min-w-[40px] sm:min-h-8 sm:min-w-8 px-2"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={payPage >= payTotalPages}
                      onClick={() => onPayPageChange(Math.min(payTotalPages, payPage + 1))}
                      aria-label="Next receipts page"
                      className="min-h-[40px] min-w-[40px] sm:min-h-8 sm:min-w-8 px-2"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
