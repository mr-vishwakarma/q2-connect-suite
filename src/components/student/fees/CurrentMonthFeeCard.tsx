import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Receipt,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatDateDMY } from '@/utils/dateUtils';
import type { StudentFeeItem, StudentPaymentItem } from '@/services/api/fee.service';
import {
  formatINR,
  formatInvoiceRef,
  formatMonthLabel,
  formatPaymentMode,
  getFeeStatusMeta,
  getInvoiceBalance,
  isInvoiceOverdue,
} from './feeStatus';

export interface CurrentMonthFeeCardProps {
  invoice: StudentFeeItem | null;
  linkedPayment: StudentPaymentItem | null;
  settings: { lateFeePerDay: number; gracePeriodDays: number };
  onViewReceipt: (receiptNo: string) => void;
  onDownloadInvoice: (payment: StudentPaymentItem) => void;
}

function StatusIcon({ statusKey }: { statusKey: 'paid' | 'partial' | 'pending' | 'overdue' }) {
  if (statusKey === 'paid') {
    return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
  if (statusKey === 'overdue') {
    return <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
  return <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
}

export function CurrentMonthFeeCard({
  invoice,
  linkedPayment,
  settings,
  onViewReceipt,
  onDownloadInvoice,
}: CurrentMonthFeeCardProps) {
  return (
    <section aria-labelledby="monthly-hostel-fees-heading" className="space-y-3">
      <div className="space-y-0.5">
        <h2
          id="monthly-hostel-fees-heading"
          className="text-base sm:text-lg font-semibold tracking-tight text-foreground"
        >
          Monthly Hostel Fees
        </h2>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Current billing period status
        </p>
      </div>

      {!invoice ? (
        <Card className="rounded-xl border border-border bg-[#0d0c11] shadow-card">
          <CardContent className="p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-2">
            <span className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
              <FileText className="w-5 h-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-foreground">No current billing invoice yet</p>
            <p className="text-xs text-muted-foreground max-w-sm">
              Your monthly hostel fee invoice will appear here once issued by the hostel office.
            </p>
          </CardContent>
        </Card>
      ) : (
        (() => {
          const overdue = isInvoiceOverdue(invoice);
          const statusMeta = getFeeStatusMeta(invoice.status, overdue);
          const baseFee = Number(invoice.amount ?? 0);
          const lateFee = Number(invoice.lateFee ?? 0);
          const discount = Number(invoice.discount ?? 0);
          const amountPaid = Number(invoice.paidAmount ?? 0);
          const balance = getInvoiceBalance(invoice);
          const invoiceRef = formatInvoiceRef(invoice);
          const receiptNo = linkedPayment?.receiptNo || invoice.receiptNo || null;
          const paymentDateRaw = linkedPayment?.paymentDate || invoice.paidDate || null;
          const paymentModeRaw = linkedPayment?.paymentMode || invoice.paymentMode || null;
          const hasPaymentDetails = Boolean(paymentDateRaw || paymentModeRaw || receiptNo);
          const isSettled = invoice.status === 'paid' && balance === 0;

          return (
            <Card
              data-testid="current-month-fee-card"
              className="rounded-xl border border-border/90 bg-[#0d0c11] shadow-card overflow-hidden"
            >
              <CardContent className="p-4 sm:p-5 space-y-4">
                {/* Invoice Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-base sm:text-lg font-semibold text-foreground leading-snug">
                      {formatMonthLabel(invoice.month)}
                    </h3>
                    <p
                      title={invoiceRef}
                      className="text-xs font-mono text-muted-foreground tabular-nums break-all sm:break-normal sm:truncate"
                    >
                      #{invoiceRef}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      'shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border whitespace-nowrap',
                      statusMeta.badgeClass
                    )}
                  >
                    <StatusIcon statusKey={statusMeta.key} />
                    <span>{statusMeta.label}</span>
                  </Badge>
                </div>

                {/* 2-Column Financial Breakdown */}
                <dl className="space-y-2.5 text-xs sm:text-sm pt-1">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-muted-foreground">Due Date</dt>
                    <dd className="text-right font-medium text-foreground tabular-nums shrink-0">
                      {invoice.dueDate ? formatDateDMY(invoice.dueDate, '—') : '—'}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-muted-foreground">Monthly Base Fee</dt>
                    <dd className="text-right font-medium text-foreground tabular-nums shrink-0">
                      ₹{formatINR(baseFee)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-muted-foreground">Surcharge / Late Fee</dt>
                    <dd
                      className={cn(
                        'text-right font-medium tabular-nums shrink-0',
                        lateFee > 0 ? 'text-red-400' : 'text-foreground'
                      )}
                    >
                      ₹{formatINR(lateFee)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-muted-foreground">Discount</dt>
                    <dd
                      className={cn(
                        'text-right font-medium tabular-nums shrink-0',
                        discount > 0 ? 'text-emerald-400' : 'text-foreground'
                      )}
                    >
                      {discount > 0 ? `-₹${formatINR(discount)}` : '₹0'}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-muted-foreground">Amount Paid</dt>
                    <dd className="text-right font-semibold text-foreground tabular-nums shrink-0">
                      ₹{formatINR(amountPaid)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 pt-2 border-t border-border/70">
                    <dt className="font-semibold text-foreground">Outstanding Due</dt>
                    <dd
                      className={cn(
                        'text-right text-sm sm:text-base font-bold tabular-nums shrink-0',
                        balance > 0 ? 'text-red-400' : 'text-emerald-400'
                      )}
                    >
                      ₹{formatINR(balance)}
                    </dd>
                  </div>
                </dl>

                {/* Payment Information / Offline Status */}
                <div className="rounded-lg bg-secondary/45 border border-border/70 px-3.5 py-2.5 text-xs space-y-1">
                  {isSettled ? (
                    <p className="text-muted-foreground leading-relaxed">
                      {paymentDateRaw
                        ? `Paid on ${formatDateDMY(paymentDateRaw, '—')}`
                        : 'Payment settled in full'}
                      {paymentModeRaw ? ` via ${formatPaymentMode(paymentModeRaw)}` : ''}
                      {linkedPayment?.adminName ? ` · Verified by ${linkedPayment.adminName}` : ''}
                    </p>
                  ) : (
                    <>
                      <p className="font-medium text-amber-300 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Pending Offline Settlement — ₹{formatINR(balance)} remaining
                        </span>
                      </p>
                      <p className="text-muted-foreground leading-relaxed">
                        {invoice.dueDate
                          ? `Please settle at the hostel office. ${settings.gracePeriodDays}-day grace period applies, then ₹${formatINR(settings.lateFeePerDay)}/day late fee.`
                          : 'Please contact the hostel office to complete payment and receive your official receipt.'}
                      </p>
                    </>
                  )}
                  {!isSettled && hasPaymentDetails && paymentDateRaw && (
                    <p className="text-muted-foreground tabular-nums">
                      Last payment: {formatDateDMY(paymentDateRaw, '—')}
                      {paymentModeRaw ? ` via ${formatPaymentMode(paymentModeRaw)}` : ''}
                    </p>
                  )}
                </div>

                {/* Actions (no fake Pay Now checkout — student online payments are disabled on backend) */}
                {receiptNo ? (
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-0.5">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => onViewReceipt(receiptNo)}
                      className="w-full sm:flex-1 min-h-[44px] border-border bg-secondary/60 hover:bg-secondary text-foreground font-medium text-xs sm:text-sm gap-2 px-3"
                    >
                      <Receipt className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">View Receipt ({receiptNo})</span>
                    </Button>
                    {linkedPayment && (
                      <Button
                        type="button"
                        onClick={() => onDownloadInvoice(linkedPayment)}
                        className="w-full sm:flex-1 min-h-[44px] bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs sm:text-sm gap-2 px-3 shadow-sm"
                      >
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Download Invoice</span>
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground text-center sm:text-left pt-0.5">
                    Your official receipt and PDF download will appear here once payment is recorded.
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })()
      )}
    </section>
  );
}
