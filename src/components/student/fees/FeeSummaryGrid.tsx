import { AlertCircle, CheckCircle2, FileText, Shield } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { StudentFeeSummaryData } from '@/services/api/fee.service';
import { formatINR } from './feeStatus';

export interface FeeSummaryGridProps {
  summary: StudentFeeSummaryData['summary'];
}

/**
 * Exactly four primary financial summary cards (2×2 on mobile/tablet, 4-in-a-row on desktop,
 * single-column below 360px for zero overflow).
 * Security deposit stays strictly separated inside Card 4 (Paid + Remaining together)
 * and is never mixed into Cards 1–3.
 */
export function FeeSummaryGrid({ summary }: FeeSummaryGridProps) {
  const billed = Number(summary.totalHostelFeesBilled ?? 0);
  const paid = Number(summary.hostelFeesPaid ?? 0);
  const outstanding = Number(summary.hostelFeesOutstanding ?? 0);
  const depositPaid = Number(summary.securityDepositPaid ?? 0);
  const depositRemaining = Number(summary.securityDepositBalance ?? 0);
  const overallCollected = Number(summary.overallAmountCollected ?? paid + depositPaid);

  const paidPct = billed > 0 ? Math.min(100, Math.round((paid / billed) * 100)) : 0;
  const hasDues = outstanding > 0;

  return (
    <section aria-labelledby="fee-summary-heading" className="space-y-2">
      <h2 id="fee-summary-heading" className="sr-only">
        Financial Summary
      </h2>

      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 lg:gap-4">
        {/* Card 1 — Total Hostel Fees (Monthly only) */}
        <Card className="h-full rounded-xl border border-border/90 bg-[#0d0c11] shadow-card">
          <CardContent className="h-full p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <span className="text-[11px] sm:text-xs font-medium text-muted-foreground leading-snug">
                Total Hostel Fees
              </span>
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-primary/15 border border-primary/25 text-purple-300 flex items-center justify-center shrink-0">
                <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </span>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p
                data-testid="summary-total-hostel-fees"
                className="text-lg sm:text-xl xl:text-2xl font-bold text-foreground tracking-tight tabular-nums leading-tight break-words"
              >
                ₹{formatINR(billed)}
              </p>
              <p className="text-[11px] text-muted-foreground leading-tight">
                Invoiced to date
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Card 2 — Total Fees Paid (Monthly only) */}
        <Card className="h-full rounded-xl border border-emerald-500/20 bg-[#0a0f0d] shadow-card">
          <CardContent className="h-full p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <span className="text-[11px] sm:text-xs font-medium text-muted-foreground leading-snug">
                Total Fees Paid
              </span>
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </span>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p
                data-testid="summary-total-fees-paid"
                className="text-lg sm:text-xl xl:text-2xl font-bold text-emerald-400 tracking-tight tabular-nums leading-tight break-words"
              >
                ₹{formatINR(paid)}
              </p>
              <p className="text-[11px] text-muted-foreground leading-tight">
                {billed > 0 ? `Successfully paid · ${paidPct}%` : 'Successfully paid'}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Card 3 — Outstanding Fees (Monthly balances only) */}
        <Card
          className={cn(
            'h-full rounded-xl border shadow-card',
            hasDues
              ? 'border-red-500/30 bg-[#140b0d]'
              : 'border-emerald-500/20 bg-[#0b100f]'
          )}
        >
          <CardContent className="h-full p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <span className="text-[11px] sm:text-xs font-medium text-muted-foreground leading-snug">
                Outstanding Fees
              </span>
              <span
                className={cn(
                  'w-7 h-7 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center shrink-0',
                  hasDues
                    ? 'bg-red-500/15 border-red-500/30 text-red-400'
                    : 'bg-emerald-500/15 border-emerald-500/25 text-emerald-400'
                )}
              >
                <AlertCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </span>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p
                data-testid="summary-outstanding-fees"
                className={cn(
                  'text-lg sm:text-xl xl:text-2xl font-bold tracking-tight tabular-nums leading-tight break-words',
                  hasDues ? 'text-red-400' : 'text-foreground'
                )}
              >
                ₹{formatINR(outstanding)}
              </p>
              <p className="text-[11px] text-muted-foreground leading-tight">
                {hasDues ? 'Pending dues' : 'All dues cleared'}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Card 4 — Security Deposit (Both Paid & Remaining inside ONE card) */}
        <Card className="h-full rounded-xl border border-teal-500/25 bg-[#0a1011] shadow-card">
          <CardContent className="h-full p-3.5 sm:p-4 flex flex-col justify-between gap-2 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <span className="text-[11px] sm:text-xs font-medium text-muted-foreground leading-snug">
                Security Deposit
              </span>
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-teal-500/15 border border-teal-500/30 text-teal-300 flex items-center justify-center shrink-0">
                <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </span>
            </div>
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-baseline justify-between gap-2 min-w-0">
                <span className="text-[11px] text-muted-foreground shrink-0">Paid</span>
                <span
                  data-testid="summary-deposit-paid"
                  className="text-sm sm:text-base font-bold text-teal-300 tabular-nums truncate"
                >
                  ₹{formatINR(depositPaid)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 min-w-0 pt-1 border-t border-teal-500/15">
                <span className="text-[11px] text-muted-foreground shrink-0">Remaining</span>
                <span
                  data-testid="summary-deposit-remaining"
                  className={cn(
                    'text-sm sm:text-base font-bold tabular-nums truncate',
                    depositRemaining > 0 ? 'text-amber-300' : 'text-emerald-400'
                  )}
                >
                  ₹{formatINR(depositRemaining)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Subtle reconciliation note (NOT a 5th card) */}
      <p className="text-[11px] text-muted-foreground px-0.5 tabular-nums">
        Overall collected:{' '}
        <span className="text-foreground/90 font-medium">₹{formatINR(overallCollected)}</span>{' '}
        (Hostel Fees ₹{formatINR(paid)} + Refundable Deposit ₹{formatINR(depositPaid)})
      </p>
    </section>
  );
}
