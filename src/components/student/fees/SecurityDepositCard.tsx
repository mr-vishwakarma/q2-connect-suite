import { Download, Printer, Shield } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { formatDateDMY } from '@/utils/dateUtils';
import {
  formatINR,
  formatPaymentMode,
  getDepositStatusMeta,
  type SecurityDepositRecord,
} from './feeStatus';

export interface SecurityDepositCardProps {
  requiredAmount: number;
  paidAmount: number;
  remainingBalance: number;
  inlineDepositPaid: number;
  deposits: SecurityDepositRecord[];
  studentUsername: string | null;
  onDownloadDepositPdf: (record: SecurityDepositRecord) => void;
  onPrintDeposit: (record: SecurityDepositRecord) => void;
}

/**
 * Visually distinct Security Deposit card (one-time refundable liability).
 * Uses strictly backend-provided values — never fabricates deductions, dates,
 * payment modes, or completion percentages.
 */
export function SecurityDepositCard({
  requiredAmount,
  paidAmount,
  remainingBalance,
  inlineDepositPaid,
  deposits,
  studentUsername,
  onDownloadDepositPdf,
  onPrintDeposit,
}: SecurityDepositCardProps) {
  const safeRequired = Math.max(0, Number(requiredAmount ?? 0));
  const safePaid = Math.max(0, Number(paidAmount ?? 0));
  const safeRemaining = Math.max(0, Number(remainingBalance ?? 0));

  const pct =
    safeRequired > 0 ? Math.min(100, Math.round((safePaid / safeRequired) * 100)) : 0;

  const progressLabel =
    safeRequired === 0
      ? 'No security deposit required'
      : pct >= 100 && safeRemaining === 0
        ? '100% Paid · Fully Settled · Refundable Liability'
        : safePaid > 0
          ? `${pct}% Paid · Partially Paid · Refundable Liability`
          : 'Outstanding Deposit Balance';

  const hasRecords = deposits.length > 0;

  return (
    <section aria-labelledby="security-deposit-heading" className="space-y-3">
      <div className="space-y-0.5">
        <h2
          id="security-deposit-heading"
          className="text-base sm:text-lg font-semibold tracking-tight text-foreground"
        >
          Security Deposit
        </h2>
        <p className="text-xs sm:text-sm text-muted-foreground">
          One-time refundable security deposit
        </p>
      </div>

      <Card
        data-testid="security-deposit-card"
        className="rounded-xl border border-teal-500/25 bg-[#0a1011] shadow-card"
      >
        <CardContent className="p-4 sm:p-5 space-y-4">
          {/* Deposit Breakdown */}
          <dl className="space-y-2.5 text-xs sm:text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">Required Deposit</dt>
              <dd className="text-right font-medium text-foreground tabular-nums shrink-0">
                ₹{formatINR(safeRequired)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">Paid Amount</dt>
              <dd className="text-right font-semibold text-teal-300 tabular-nums shrink-0">
                ₹{formatINR(safePaid)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 pt-2 border-t border-teal-500/20">
              <dt className="font-semibold text-foreground">Remaining Balance</dt>
              <dd
                className={cn(
                  'text-right text-sm sm:text-base font-bold tabular-nums shrink-0',
                  safeRemaining > 0 ? 'text-amber-300' : 'text-emerald-400'
                )}
              >
                ₹{formatINR(safeRemaining)}
              </dd>
            </div>
          </dl>

          {/* Accessible Real-Data Progress Bar */}
          {safeRequired > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[11px] sm:text-xs text-muted-foreground">{progressLabel}</p>
              <Progress
                value={pct}
                aria-label="Security deposit payment progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-valuetext={`${pct}% paid, ₹${formatINR(safePaid)} of ₹${formatINR(safeRequired)}`}
                className="h-2 bg-secondary"
                indicatorClassName={
                  pct >= 100 && safeRemaining === 0 ? 'bg-emerald-400' : 'bg-teal-400'
                }
              />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{progressLabel}</p>
          )}

          {/* Deposit Receipt Details */}
          {hasRecords ? (
            <div className="space-y-3 pt-1">
              {deposits.map((d) => {
                const displayReceiptNo =
                  d.receipt_no || (studentUsername ? `SD-${studentUsername}` : 'Pending');
                const meta = getDepositStatusMeta(d.status, d.paid_amount, d.amount);
                const modeLabel = formatPaymentMode(d.payment_mode);
                const canDownload = d.paid_amount > 0 || d.status === 'collected';

                return (
                  <div
                    key={d.id}
                    className="rounded-lg bg-secondary/35 border border-border/70 p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 space-y-0.5">
                        <p
                          title={displayReceiptNo}
                          className="text-xs font-mono font-semibold text-foreground break-all sm:truncate"
                        >
                          {displayReceiptNo}
                        </p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {d.collected_date
                            ? `Collected: ${formatDateDMY(d.collected_date, 'Pending')}`
                            : 'Collection date pending'}
                          {modeLabel !== '—' ? ` · ${modeLabel}` : ''}
                        </p>
                        {d.refund_date && (
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            Refunded: {formatDateDMY(d.refund_date, '—')}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <Badge
                          variant="outline"
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-semibold border whitespace-nowrap',
                            meta.badgeClass
                          )}
                        >
                          {meta.label}
                        </Badge>
                        {modeLabel !== '—' && (
                          <span className="text-[10px] font-medium text-muted-foreground">
                            {modeLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    {canDownload && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => onDownloadDepositPdf(d)}
                          className="w-full sm:flex-1 min-h-[44px] border-primary/40 bg-primary/10 hover:bg-primary/20 text-purple-200 text-xs sm:text-sm font-medium gap-2"
                        >
                          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Download Deposit PDF</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => onPrintDeposit(d)}
                          className="w-full sm:w-auto min-h-[44px] border-border bg-secondary/60 hover:bg-secondary text-foreground text-xs sm:text-sm font-medium gap-2"
                        >
                          <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Print</span>
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg bg-secondary/30 border border-border/60 p-4 flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg bg-teal-500/15 text-teal-300 flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs sm:text-sm font-medium text-foreground">
                  {inlineDepositPaid > 0
                    ? `₹${formatINR(inlineDepositPaid)} recorded alongside fee payments`
                    : 'No deposit receipts recorded yet'}
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {inlineDepositPaid > 0
                    ? 'View your payment receipts in the Receipts tab for combined transaction details.'
                    : safeRequired > 0
                      ? `Required refundable security deposit is ₹${formatINR(safeRequired)}.`
                      : 'No security deposit is currently recorded on your account.'}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
