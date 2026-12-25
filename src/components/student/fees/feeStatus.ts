import type { StudentFeeItem, StudentPaymentItem } from '@/services/api/fee.service';

export interface SecurityDepositRecord {
  id: string;
  receipt_no: string | null;
  amount: number;
  paid_amount: number;
  payment_mode: 'cash' | 'upi' | 'bank' | 'online' | null;
  status: 'pending' | 'collected' | 'held' | 'refunded' | 'forfeited';
  collected_date: string | null;
  refund_date?: string | null;
  admin_name: string | null;
  notes: string | null;
}

export type FeeDisplayStatus = 'paid' | 'partial' | 'pending' | 'overdue';

export interface StatusMeta {
  key: FeeDisplayStatus;
  label: string;
  compactLabel: string;
  badgeClass: string;
}

export function formatINR(value: number | null | undefined): string {
  const numeric = Number(value);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  return safe.toLocaleString('en-IN');
}

export function getInvoiceTotal(fee: Pick<StudentFeeItem, 'amount' | 'lateFee' | 'discount'>): number {
  const base = Number(fee.amount ?? 0);
  const late = Number(fee.lateFee ?? 0);
  const disc = Number(fee.discount ?? 0);
  return Math.max(0, base + late - disc);
}

export function getInvoiceBalance(
  fee: Pick<StudentFeeItem, 'amount' | 'lateFee' | 'discount' | 'paidAmount' | 'status'>
): number {
  if (fee.status === 'paid') return 0;
  const total = getInvoiceTotal(fee);
  const paid = Number(fee.paidAmount ?? 0);
  return Math.max(0, total - paid);
}

export function isInvoiceOverdue(
  fee: Pick<StudentFeeItem, 'status' | 'dueDate'>,
  now: Date = new Date()
): boolean {
  if (fee.status === 'paid' || !fee.dueDate) return false;
  const due = new Date(fee.dueDate);
  if (Number.isNaN(due.getTime())) return false;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  return dueDay.getTime() < startOfToday.getTime();
}

export function getFeeStatusMeta(
  status: StudentFeeItem['status'],
  overdue: boolean
): StatusMeta {
  if (status === 'paid') {
    return {
      key: 'paid',
      label: 'Paid · Settled',
      compactLabel: 'Paid',
      badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    };
  }
  if (overdue) {
    return {
      key: 'overdue',
      label: 'Overdue',
      compactLabel: 'Overdue',
      badgeClass: 'bg-red-500/15 text-red-400 border-red-500/35',
    };
  }
  if (status === 'partial') {
    return {
      key: 'partial',
      label: 'Partially Paid',
      compactLabel: 'Partial',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    };
  }
  return {
    key: 'pending',
    label: 'Pending',
    compactLabel: 'Pending',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  };
}

export function getDepositStatusMeta(
  status: SecurityDepositRecord['status'],
  paidAmount: number,
  requiredAmount: number
): { label: string; badgeClass: string } {
  switch (status) {
    case 'collected':
      return {
        label: 'Fully Settled',
        badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    case 'held':
      return {
        label: 'Held',
        badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/35',
      };
    case 'refunded':
      return {
        label: 'Refunded',
        badgeClass: 'bg-secondary text-foreground border-border',
      };
    case 'forfeited':
      return {
        label: 'Forfeited',
        badgeClass: 'bg-red-500/15 text-red-400 border-red-500/35',
      };
    case 'pending':
    default:
      if (paidAmount > 0 && paidAmount < requiredAmount) {
        return {
          label: 'Partially Paid',
          badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
        };
      }
      return {
        label: 'Pending',
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      };
  }
}

export function formatMonthLabel(raw: string | null | undefined): string {
  if (!raw) return 'Billing Period';
  const trimmed = raw.trim();
  const ymMatch = trimmed.match(/^(\d{4})-(\d{1,2})$/);
  if (ymMatch) {
    const year = Number(ymMatch[1]);
    const monthIdx = Number(ymMatch[2]) - 1;
    const d = new Date(year, monthIdx, 1);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
  }
  return trimmed;
}

export function deriveCurrentInvoice(
  fees: StudentFeeItem[],
  now: Date = new Date()
): StudentFeeItem | null {
  if (fees.length === 0) return null;

  const year = now.getFullYear();
  const monthNum = String(now.getMonth() + 1).padStart(2, '0');
  const currentYm = `${year}-${monthNum}`;
  const currentLong = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toLowerCase();
  const currentShort = now.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).toLowerCase();

  const exactMatch = fees.find((f) => {
    const normalized = (f.month || '').trim().toLowerCase();
    return normalized === currentYm || normalized === currentLong || normalized === currentShort;
  });
  if (exactMatch) return exactMatch;

  const latestOpen = fees.find((f) => f.status !== 'paid');
  return latestOpen ?? fees[0];
}

export function findPaymentForInvoice(
  invoice: StudentFeeItem,
  payments: StudentPaymentItem[]
): StudentPaymentItem | null {
  if (payments.length === 0) return null;
  if (invoice.receiptNo) {
    const byReceipt = payments.find((p) => p.receiptNo === invoice.receiptNo);
    if (byReceipt) return byReceipt;
  }
  const targetMonth = (invoice.month || '').trim().toLowerCase();
  if (!targetMonth) return null;
  return payments.find((p) => (p.month || '').trim().toLowerCase() === targetMonth) ?? null;
}

export function formatPaymentMode(mode: string | null | undefined): string {
  if (!mode || !mode.trim()) return '—';
  return mode.trim().toUpperCase();
}

export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatInvoiceRef(fee: Pick<StudentFeeItem, '_id' | 'receiptNo'>): string {
  if (fee.receiptNo && fee.receiptNo.trim()) {
    return fee.receiptNo.trim();
  }
  const suffix = (fee._id || '').slice(-6).toUpperCase();
  return suffix ? `INV-${suffix}` : 'INV';
}
