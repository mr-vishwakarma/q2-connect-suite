/**
 * CollectPaymentDialog — Race-Safe Dynamic Fee Calculation & Payment Collection
 *
 * Implements:
 * - Single authoritative backend calculation with monotonic request-ID guard
 *   (prevents stale responses from flipping Fee Month or overwriting typed amounts)
 * - Accurate 4-state status banner (Already Paid, Overdue, Within Grace Period, Upcoming)
 * - Per-month discount reset so discounts never bleed across months
 * - Separate security deposit handling and duplicate-submission prevention
 */
import { useState, useCallback, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Check, Receipt, AlertCircle, Clock, ShieldCheck, CalendarClock } from 'lucide-react';
import { feeService } from '@/services/api/fee.service';
import type { Student } from '@/types';

interface PaymentFormState {
  pMonth: string;
  pAmount: number;
  pLateFee: number;
  pDiscount: number;
  pDeposit: number;
  pReceived: number;
  pMode: 'cash' | 'upi' | 'bank';
  pNotes: string;
}

interface CalculationDetails {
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
  discount?: number;
  depositDue: number;
  isDepositFullyPaid?: boolean;
  securityDepositRequired?: number;
  securityDepositCollected?: number;
  totalPayable: number;
  status: string;
}

interface CollectPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedStudent: Student | null;
  initialValues: PaymentFormState;
  monthOptions: string[];
  onSubmit: (form: PaymentFormState) => Promise<void>;
}

export type { PaymentFormState };

export function CollectPaymentDialog({
  open,
  onOpenChange,
  selectedStudent,
  initialValues,
  monthOptions,
  onSubmit,
}: CollectPaymentDialogProps) {
  const [form, setForm] = useState<PaymentFormState>(initialValues);
  const [submitting, setSubmitting] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [calcDetails, setCalcDetails] = useState<CalculationDetails | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);

  const initialValuesRef = useRef(initialValues);
  initialValuesRef.current = initialValues;

  // Monotonic sequence guard ensures out-of-order HTTP responses never overwrite the active month/student
  const requestSeqRef = useRef(0);
  const activeContextRef = useRef<{ studentId: string; month: string }>({ studentId: '', month: '' });

  const fetchCalculation = useCallback(async (studentId: string, month: string) => {
    if (!studentId || !month) return;
    const seq = ++requestSeqRef.current;
    activeContextRef.current = { studentId, month };
    setCalculating(true);
    setCalcError(null);

    try {
      const res = await feeService.calculatePayableFee({
        studentId,
        feeMonth: month,
      });

      // Drop stale responses if dialog closed, student changed, or user picked another month
      if (
        seq !== requestSeqRef.current ||
        activeContextRef.current.studentId !== studentId ||
        activeContextRef.current.month !== month
      ) {
        return;
      }

      if (res.success && res.data) {
        const c = res.data;
        setCalcDetails(c);
        const isSettled = c.status === 'paid';
        const newAmount = isSettled ? 0 : c.outstandingAmount > 0 ? c.outstandingAmount : c.baseFee;
        const newLateFee = isSettled ? 0 : c.applicableLateFee || 0;
        const newDiscount = isSettled ? 0 : Number(c.discount || 0);
        const newDeposit = c.depositDue || 0;
        const newTotal = isSettled
          ? newDeposit
          : Math.max(0, newAmount + newLateFee + newDeposit - newDiscount);

        setForm((prev) => ({
          ...prev,
          // Strictly preserve the user-selected month (never overwrite from backend clamping)
          pMonth: month,
          pAmount: newAmount,
          pLateFee: newLateFee,
          pDiscount: newDiscount,
          pDeposit: newDeposit,
          pReceived: newTotal,
        }));
      }
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      console.warn('[CollectPaymentDialog] Fee calculation error:', err);
      setCalcDetails(null);
      setCalcError('Could not fetch live fee policy. Please verify amounts manually before confirming.');
    } finally {
      if (seq === requestSeqRef.current) {
        setCalculating(false);
      }
    }
  }, []);

  // Reset form and fetch EXACTLY ONCE when dialog opens or selected student changes
  useEffect(() => {
    if (!open || !selectedStudent?.id) {
      requestSeqRef.current += 1;
      activeContextRef.current = { studentId: '', month: '' };
      setCalcDetails(null);
      setCalcError(null);
      setCalculating(false);
      return;
    }

    const nextInitial = initialValuesRef.current;
    setForm(nextInitial);
    setCalcDetails(null);
    setCalcError(null);
    void fetchCalculation(selectedStudent.id, nextInitial.pMonth);
  }, [open, selectedStudent?.id, fetchCalculation]);

  const handleMonthChange = useCallback(
    (nextMonth: string) => {
      if (!selectedStudent?.id || !nextMonth || nextMonth === form.pMonth) return;
      setCalcDetails(null);
      setForm((prev) => ({ ...prev, pMonth: nextMonth, pDiscount: 0 }));
      void fetchCalculation(selectedStudent.id, nextMonth);
    },
    [selectedStudent?.id, form.pMonth, fetchCalculation]
  );

  const set = useCallback(<K extends keyof PaymentFormState>(key: K, value: PaymentFormState[K]) => {
    setForm((prev) => {
      const updated = { ...prev, [key]: value };
      if (key === 'pAmount' || key === 'pLateFee' || key === 'pDiscount' || key === 'pDeposit') {
        const computedTotal = Math.max(
          0,
          Number(updated.pAmount || 0) +
            Number(updated.pLateFee || 0) +
            Number(updated.pDeposit || 0) -
            Number(updated.pDiscount || 0)
        );
        updated.pReceived = computedTotal;
      }
      return updated;
    });
  }, []);

  const totalFeeDue = Math.max(0, form.pAmount + form.pLateFee - form.pDiscount);
  const dueDateLabel = calcDetails?.dueDate
    ? new Date(calcDetails.dueDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : null;
  const isAlreadySettled = calcDetails?.status === 'paid' && form.pAmount === 0 && form.pDeposit === 0;

  const handleSubmit = async () => {
    if (submitting || calculating || form.pReceived <= 0) return;
    setSubmitting(true);
    try {
      await onSubmit(form);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-foreground flex items-center gap-2">
            <Receipt className="w-5 h-5 text-primary" />
            Collect Payment
          </DialogTitle>
          <DialogDescription>
            Applies hostel fee rules, grace periods, and separate security deposits for the selected month.
          </DialogDescription>
        </DialogHeader>

        {selectedStudent && (
          <div className="space-y-4">
            {/* Student Header Summary */}
            <div className="p-3 bg-secondary/80 border border-border/80 rounded-xl flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-foreground text-sm truncate">{selectedStudent.name}</p>
                <p className="text-xs text-muted-foreground">
                  User ID: <span className="font-mono text-foreground font-medium">@{selectedStudent.username}</span> • Room:{' '}
                  <span className="font-mono text-foreground font-medium">{selectedStudent.room_no || 'N/A'}</span>
                </p>
              </div>
              {selectedStudent.hostel && (
                <Badge variant="outline" className="text-xs bg-background shrink-0">
                  {selectedStudent.hostel}
                </Badge>
              )}
            </div>

            {/* Dynamic Calculation Status Banner */}
            {calculating ? (
              <div className="p-2.5 bg-secondary/50 border border-border rounded-xl text-xs text-muted-foreground flex items-center gap-2">
                <Clock className="w-4 h-4 animate-spin text-primary shrink-0" />
                <span>Calculating fee policy &amp; grace period for {form.pMonth}...</span>
              </div>
            ) : calcError ? (
              <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{calcError}</span>
              </div>
            ) : calcDetails ? (
              calcDetails.status === 'paid' ? (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Already Paid for {form.pMonth}.</span>
                    <p className="text-amber-300/85 mt-0.5">
                      Previously collected: ₹{calcDetails.paidAmount.toLocaleString('en-IN')}. Only outstanding security deposit can be collected for this month.
                    </p>
                  </div>
                </div>
              ) : calcDetails.isOverdue ? (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-start gap-2">
                  <Clock className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Overdue Fee Policy Applied</span>
                    <p className="text-rose-300/90 mt-0.5">
                      Due on {dueDateLabel || 'due date'} ({calcDetails.overdueDays} days past due
                      {typeof calcDetails.gracePeriodDays === 'number'
                        ? `, ${calcDetails.gracePeriodDays}-day grace ended`
                        : ''}
                      ). Late fee: ₹{calcDetails.applicableLateFee.toLocaleString('en-IN')}
                      {calcDetails.chargeableDays && calcDetails.lateFeePerDay
                        ? ` (${calcDetails.chargeableDays} × ₹${calcDetails.lateFeePerDay}/day)`
                        : ''}.
                    </p>
                  </div>
                </div>
              ) : calcDetails.overdueDays > 0 ? (
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs text-emerald-400 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Within grace period ({calcDetails.overdueDays}
                    {typeof calcDetails.gracePeriodDays === 'number' ? ` of ${calcDetails.gracePeriodDays}` : ''} days past{' '}
                    {dueDateLabel || 'due date'}). Late fee: ₹0.
                  </span>
                </div>
              ) : (
                <div className="p-2.5 bg-blue-500/10 border border-blue-500/25 rounded-xl text-xs text-blue-300 flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>
                    Upcoming cycle{dueDateLabel ? ` (due ${dueDateLabel})` : ''}. Late fee: ₹0
                    {typeof calcDetails.gracePeriodDays === 'number'
                      ? ` (${calcDetails.gracePeriodDays}-day grace period applies after due date).`
                      : '.'}
                  </span>
                </div>
              )
            ) : null}

            {/* Form Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Fee Month</Label>
                <Select value={form.pMonth} onValueChange={handleMonthChange}>
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {monthOptions.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Monthly Rent Due (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  className="h-9"
                  value={form.pAmount}
                  onChange={(e) => set('pAmount', Math.max(0, Number(e.target.value)))}
                />
              </div>

              <div>
                <Label className="text-xs flex items-center justify-between">
                  <span>Late Fee (₹)</span>
                  {calcDetails?.applicableLateFee ? (
                    <span className="text-[10px] text-amber-400 font-normal">Hostel Rule</span>
                  ) : null}
                </Label>
                <Input
                  type="number"
                  min="0"
                  className="h-9"
                  value={form.pLateFee}
                  onChange={(e) => set('pLateFee', Math.max(0, Number(e.target.value)))}
                />
              </div>

              <div>
                <Label className="text-xs">Discount / Waiver (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  className="h-9"
                  value={form.pDiscount}
                  onChange={(e) => set('pDiscount', Math.max(0, Number(e.target.value)))}
                />
              </div>

              <div>
                <Label className="text-xs flex items-center justify-between">
                  <span>Security Deposit (₹)</span>
                  {calcDetails?.isDepositFullyPaid || calcDetails?.depositDue === 0 ? (
                    <span className="text-[10px] text-emerald-400 font-normal">Settled</span>
                  ) : calcDetails?.depositDue ? (
                    <span className="text-[10px] text-blue-400 font-normal">Due: ₹{calcDetails.depositDue}</span>
                  ) : null}
                </Label>
                <Input
                  type="number"
                  min="0"
                  className="h-9"
                  value={form.pDeposit}
                  onChange={(e) => set('pDeposit', Math.max(0, Number(e.target.value)))}
                />
              </div>

              <div>
                <Label className="text-xs font-bold text-primary">Amount Received (₹)</Label>
                <Input
                  type="number"
                  min="0"
                  className="h-9 font-bold text-foreground border-primary/50"
                  value={form.pReceived}
                  onChange={(e) => set('pReceived', Math.max(0, Number(e.target.value)))}
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Payment Mode</Label>
              <Select value={form.pMode} onValueChange={(v: 'cash' | 'upi' | 'bank') => set('pMode', v)}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="upi">UPI / Dynamic QR</SelectItem>
                  <SelectItem value="cash">Cash at Front Desk</SelectItem>
                  <SelectItem value="bank">Direct Bank Transfer / NEFT</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs">Notes (optional)</Label>
              <Textarea
                value={form.pNotes}
                onChange={(e) => set('pNotes', e.target.value)}
                placeholder="e.g. UTR / Transaction ID or remark"
                rows={2}
                className="text-xs"
              />
            </div>

            {/* Breakdown Summary Card */}
            <div className="p-3 bg-secondary/70 border border-border/80 rounded-xl text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Selected Month:</span>
                <span className="font-semibold text-foreground">{form.pMonth}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Monthly Rent:</span>
                <span className="font-mono text-foreground">₹{form.pAmount.toLocaleString('en-IN')}</span>
              </div>
              {form.pLateFee > 0 && (
                <div className="flex justify-between text-amber-400">
                  <span>+ Late Fee:</span>
                  <span className="font-mono">+₹{form.pLateFee.toLocaleString('en-IN')}</span>
                </div>
              )}
              {form.pDiscount > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>- Discount:</span>
                  <span className="font-mono">-₹{form.pDiscount.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between font-medium pt-1 border-t border-border/50">
                <span className="text-foreground">Monthly Fee Due:</span>
                <span className="font-mono text-foreground font-bold">₹{totalFeeDue.toLocaleString('en-IN')}</span>
              </div>
              {form.pDeposit > 0 && (
                <div className="flex justify-between text-blue-400">
                  <span>+ Security Deposit (Separate):</span>
                  <span className="font-mono">₹{form.pDeposit.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between text-primary font-extrabold text-sm pt-1.5 border-t border-border">
                <span>Total Amount Receiving:</span>
                <span className="font-mono text-base">₹{form.pReceived.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <Button
              className="w-full h-10 font-bold"
              onClick={handleSubmit}
              disabled={submitting || calculating || isAlreadySettled || form.pReceived <= 0}
            >
              {submitting ? (
                'Processing & Generating Receipts...'
              ) : isAlreadySettled ? (
                'Fee & Deposit Already Settled'
              ) : form.pReceived <= 0 ? (
                'Enter Amount to Collect'
              ) : (
                <>
                  <Check className="w-4 h-4 mr-2" />
                  {form.pAmount > 0 && form.pDeposit > 0
                    ? 'Confirm Collection & Generate Both Receipts'
                    : form.pDeposit > 0
                      ? 'Confirm Collection & Generate Security Deposit Receipt'
                      : 'Confirm Collection & Generate Fee Receipt'}
                </>
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
