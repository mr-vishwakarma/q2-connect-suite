import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { CollectPaymentDialog, PaymentFormState } from './components/CollectPaymentDialog';
import { StudentProfileHistory } from './components/StudentProfileHistory';
import { StudentFeeMatrix, MatrixStudentRecord, FeeStatusType } from './components/StudentFeeMatrix';
import { useEffect, useState, useCallback, useMemo, startTransition } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useHostel } from '@/contexts/HostelContext';
import { useAuth } from '@/hooks/useAuth';
import { feeService, settingsService } from '@/services/api';
import type { FeeDashboardData } from '@/services/api/fee.service';
import { Student, Fee, Payment, SecurityDeposit, Deposit } from '@/types';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { toast } from 'react-toastify';
import {
  Search, IndianRupee, Calendar, Check, Filter, Download, TrendingUp,
  AlertCircle, Wallet, Users, FileText, Receipt, Plus, User, Printer,
  LayoutGrid, List, Clock, AlertTriangle, ArrowUpRight, Percent, Building2,
  ArrowUpDown, ArrowUp, ArrowDown, Mail
} from 'lucide-react';
import { format, parseISO, startOfMonth, endOfMonth, isWithinInterval, differenceInDays, addMonths, addDays } from 'date-fns';
import {
  downloadReceipt,
  ReceiptData,
  downloadHistoryReceipt,
  HistoryReceiptData,
  getHistoryReceiptBlob,
  FeeReceiptData,
  SecurityDepositReceiptData,
  downloadFeeReceipt,
  downloadSecurityDepositReceipt,
} from '@/lib/receiptPdf';
import { ReceiptsSuccessModal } from './components/ReceiptsSuccessModal';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { getAvatarUrl } from '@/utils/imageUtils';
import { formatDateDMY } from '@/utils/dateUtils';
import { getErrorMessage } from '@/utils/errorHandling';

const generateMonthOptions = () => {
  const options = [];
  for (let i = -3; i <= 6; i++) {
    options.push(format(addMonths(new Date(), i), 'MMMM yyyy'));
  }
  return options;
};
const MONTH_OPTIONS = generateMonthOptions();

const genReceiptNo = () =>
  `RCPT-${format(new Date(), 'yyyyMMdd')}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

interface FeeDashboardSummary {
  totalStudents?: number;
  totalExpected?: number;
  totalCollected?: number;
  totalPending?: number;
  overdueAmount?: number;
  upcomingAmount?: number;
  collectionRate?: number;
  paidCount?: number;
  pendingCount?: number;
  overdueCount?: number;
  upcomingCount?: number;
}

type FeeDashboardResponseData = FeeDashboardData & {
  summary?: FeeDashboardSummary;
};

export default function FeeManagement() {
  const { selectedHostel, selectedHostelId, isLoading: hostelLoading } = useHostel();
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [fees, setFees] = useState<Fee[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [serverSummary, setServerSummary] = useState<FeeDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [selectedMonth, setSelectedMonth] = useState<string>(format(new Date(), 'MMMM yyyy'));
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalStudents, setTotalStudents] = useState(0);

  // Column sorting state (Default: Room Number — Ascending natural order)
  type SortField = 'room' | 'name' | 'monthlyFee' | 'lateFee' | 'depositDue' | 'totalDue' | 'dueDate' | 'status';
  const [sortField, setSortField] = useState<SortField>('room');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const handleSort = (field: SortField) => {
    setCurrentPage(1);
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const naturalRoomCompare = (a?: string | null, b?: string | null) => {
    const roomA = (a || '').trim();
    const roomB = (b || '').trim();
    return roomA.localeCompare(roomB, undefined, { numeric: true, sensitivity: 'base' });
  };

  const [lateFeeSetting, setLateFeeSetting] = useState(20);
  const [gracePeriodSetting, setGracePeriodSetting] = useState(5);

  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [showProfileDialog, setShowProfileDialog] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [paymentInitialValues, setPaymentInitialValues] = useState<PaymentFormState>({
    pMonth: format(new Date(), 'MMMM yyyy'),
    pAmount: 0, pLateFee: 0, pDiscount: 0, pDeposit: 0, pReceived: 0,
    pMode: 'upi', pNotes: '',
  });

  const [paymentReceipts, setPaymentReceipts] = useState<{
    feeReceipt?: FeeReceiptData | null;
    depositReceipt?: SecurityDepositReceiptData | null;
  } | null>(null);
  const [showReceiptsModal, setShowReceiptsModal] = useState(false);

  const [emailingStudentId, setEmailingStudentId] = useState<string | null>(null);

  const handleSendEmail = async (s: Student) => {
    if (!s.id) return;
    try {
      setEmailingStudentId(s.id);
      const res = await feeService.sendFeeReminder(s.id, selectedMonth);
      if (res.success) {
        toast.success(`Fee statement email sent successfully to ${s.name}!`);
      } else {
        toast.error(res.message || 'Failed to send fee statement email');
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to send fee statement email'));
    } finally {
      setEmailingStudentId(null);
    }
  };

  const currentMonth = format(new Date(), 'MMMM yyyy');

  useEffect(() => {
    const timer = setTimeout(() => {
      // startTransition: large filteredRecords recomputation is non-urgent
      startTransition(() => {
        setDebouncedSearch(searchQuery);
        setCurrentPage(1);
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchData = useCallback(async (isMounted?: () => boolean) => {
    const targetBranch = selectedHostel || selectedHostelId;
    if (hostelLoading && !targetBranch) {
      return;
    }

    try {
      const dashboardParams = {
        hostel: selectedHostel || undefined,
        page: currentPage,
        limit: 100,
        sortBy: sortField === 'name' ? 'name' : 'roomNo',
        sortOrder,
        ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
        ...(filterStatus !== 'all' ? { status: filterStatus } : {}),
        ...(selectedMonth ? { month: selectedMonth } : {}),
      };

      const [response, settingsResponse] = await Promise.all([
        feeService.getFeeDashboard(
          dashboardParams as Parameters<typeof feeService.getFeeDashboard>[0]
        ),
        targetBranch
          ? settingsService.getHostelSettings(targetBranch).catch((err) => {
              console.warn('FeeManagement settings fallback:', err);
              return { success: false, data: null };
            })
          : Promise.resolve({ success: false, data: null }),
      ]);

      if (isMounted && !isMounted()) return;

      if (response.success && response.data) {
        const data = response.data as FeeDashboardResponseData;
        const { students, fees, payments, deposits, totalPages, total, summary } = data;
        setStudents(students || []);
        setFees(fees || []);
        setPayments(payments || []);
        setDeposits(deposits || []);
        setServerSummary(summary ?? null);
        setTotalPages(totalPages || 1);
        setTotalStudents(summary?.totalStudents ?? total ?? (students || []).length);
      }

      if (settingsResponse.success && settingsResponse.data) {
        setLateFeeSetting(settingsResponse.data.lateFeePerDay ?? 20);
        setGracePeriodSetting(settingsResponse.data.gracePeriodDays ?? 5);
      }
    } catch (e) {
      if (isMounted && !isMounted()) return;
      console.error(e);
      toast.error('Failed to load fee data', { toastId: 'fee-load-error' });
    } finally {
      if (!isMounted || isMounted()) {
        if (!hostelLoading || targetBranch) {
          setLoading(false);
        }
      }
    }
  }, [selectedHostel, selectedHostelId, hostelLoading, currentPage, sortField, sortOrder, debouncedSearch, filterStatus, selectedMonth]);

  useEffect(() => {
    let active = true;
    fetchData(() => active);
    return () => {
      active = false;
    };
  }, [fetchData]);

  // O(1) pre-indexed Maps for fees, payments, and deposits
  const feesByStudent = useMemo(() => {
    const map = new Map<string, Fee[]>();
    for (let i = 0; i < fees.length; i++) {
      const f = fees[i];
      const list = map.get(f.student_id);
      if (list) list.push(f);
      else map.set(f.student_id, [f]);
    }
    return map;
  }, [fees]);

  const paymentsByStudent = useMemo(() => {
    const map = new Map<string, Payment[]>();
    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      const list = map.get(p.student_id);
      if (list) list.push(p);
      else map.set(p.student_id, [p]);
    }
    return map;
  }, [payments]);

  const { depositByStudent, collectedDepositByStudent } = useMemo(() => {
    const firstMap = new Map<string, Deposit>();
    const collectedMap = new Map<string, number>();
    for (let i = 0; i < deposits.length; i++) {
      const d = deposits[i];
      if (!firstMap.has(d.student_id)) {
        firstMap.set(d.student_id, d);
      }
      if (d.status === 'collected' || d.status === 'active' || d.status === 'held') {
        const amt = d.paid_amount !== undefined ? d.paid_amount : (d.amount || 0);
        collectedMap.set(d.student_id, (collectedMap.get(d.student_id) || 0) + amt);
      }
    }
    return { depositByStudent: firstMap, collectedDepositByStudent: collectedMap };
  }, [deposits]);

  // Build matrix records with enhanced status classification (O(N) with Hash Indexing)
  const records: MatrixStudentRecord[] = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const next7Days = addDays(today, 7);

    // O(1) Lookup Map for the selected month fee
    const currentFeeByStudent = new Map<string, (typeof fees)[0]>();
    for (let i = 0; i < fees.length; i++) {
      const f = fees[i];
      if (f.month === selectedMonth) {
        currentFeeByStudent.set(f.student_id, f);
      }
    }

    return students.map((s) => {
      const currentFee = currentFeeByStudent.get(s.id);
      const isExpired = s.valid_date ? new Date(s.valid_date) < today : false;

      // Base monthly fee from student's contracted rent or currentFee
      const monthlyFee = s.fees ? Number(s.fees) : Number(currentFee?.amount || 0);

      const isPaid =
        currentFee?.status === 'paid' ||
        (Boolean(currentFee) &&
          (currentFee?.paid_amount || 0) >=
            monthlyFee + (currentFee?.late_fee || 0) - (currentFee?.discount || 0));

      let dueDate: Date | null = null;
      if (currentFee?.due_date) {
        dueDate = new Date(currentFee.due_date);
      } else if (s.start_date) {
        // Derive monthly recurring due date from student's canonical joining date anchor for selectedMonth
        try {
          const joinDate = new Date(s.start_date);
          const selDate = new Date(`01 ${selectedMonth}`);
          if (!isNaN(joinDate.getTime()) && !isNaN(selDate.getTime())) {
            const targetYear = selDate.getFullYear();
            const targetMonth = selDate.getMonth();
            const maxDays = new Date(targetYear, targetMonth + 1, 0).getDate();
            const targetDay = Math.min(joinDate.getDate(), maxDays);
            dueDate = new Date(targetYear, targetMonth, targetDay, 0, 0, 0, 0);
          }
        } catch {
          // fallback
        }
      }
      if (!dueDate && s.valid_date) {
        dueDate = new Date(s.valid_date);
      }

      let lateFee = 0;
      let status: FeeStatusType = 'pending';

      if (isPaid) {
        status = 'paid';
        lateFee = currentFee?.late_fee || 0;
      } else if (dueDate) {
        const daysDifference = differenceInDays(today, dueDate);
        if (daysDifference > gracePeriodSetting || isExpired) {
          status = 'overdue';
          const chargeableDays = daysDifference > gracePeriodSetting ? daysDifference - gracePeriodSetting : 0;
          lateFee = chargeableDays * lateFeeSetting;
          if (currentFee?.late_fee && currentFee.late_fee > lateFee) {
            lateFee = currentFee.late_fee;
          }
        } else if (dueDate >= today && dueDate <= next7Days) {
          status = 'upcoming';
        } else {
          status = 'pending';
        }
      } else if (isExpired) {
        status = 'overdue';
      } else {
        status = 'pending';
      }

      // Compute deposit due via O(1) pre-indexed deposit map
      const studentCollectedDeposit = collectedDepositByStudent.get(s.id) || 0;
      const requiredDeposit = s.security_deposit || 0;
      const depositDue = Math.max(0, requiredDeposit - studentCollectedDeposit);

      const paidAmount = isPaid ? 0 : currentFee?.paid_amount || 0;
      const discount = isPaid ? 0 : currentFee?.discount || 0;
      const monthOutstanding = isPaid ? 0 : Math.max(0, monthlyFee + lateFee - discount - paidAmount);
      const totalDue = monthOutstanding;
      if (monthOutstanding === 0 && (currentFee || isPaid)) {
        status = 'paid';
      }

      return {
        student: s,
        currentFee,
        isExpired,
        pending: monthOutstanding,
        lateFee,
        depositDue,
        totalDue,
        status,
        dueDate: currentFee?.due_date || s.valid_date,
      };
    });
  }, [students, fees, collectedDepositByStudent, selectedMonth, gracePeriodSetting, lateFeeSetting]);

  // Filtered records
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      const q = debouncedSearch.toLowerCase().trim();
      const matchSearch =
        !q ||
        r.student.name.toLowerCase().includes(q) ||
        r.student.username.toLowerCase().includes(q) ||
        (r.student.room_no && r.student.room_no.toLowerCase().includes(q)) ||
        (r.student.parent_phone && r.student.parent_phone.includes(q));

      const matchStatus = filterStatus === 'all' || r.status === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [records, debouncedSearch, filterStatus]);

  // Sorted records applying column sorting with natural room collation and stable secondary sort
  const sortedRecords = useMemo(() => {
    return [...filteredRecords].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'room':
          cmp = naturalRoomCompare(a.student.room_no, b.student.room_no);
          break;
        case 'name':
          cmp = (a.student.name || '').localeCompare(b.student.name || '');
          break;
        case 'monthlyFee':
          cmp = (a.student.fees || 0) - (b.student.fees || 0);
          break;
        case 'lateFee':
          cmp = (a.lateFee || 0) - (b.lateFee || 0);
          break;
        case 'depositDue':
          cmp = (a.depositDue || 0) - (b.depositDue || 0);
          break;
        case 'totalDue':
          cmp = (a.totalDue || 0) - (b.totalDue || 0);
          break;
        case 'dueDate': {
          const timeA = a.dueDate ? new Date(a.dueDate).getTime() : 0;
          const timeB = b.dueDate ? new Date(b.dueDate).getTime() : 0;
          cmp = timeA - timeB;
          break;
        }
        case 'status':
          cmp = (a.status || '').localeCompare(b.status || '');
          break;
        default:
          cmp = naturalRoomCompare(a.student.room_no, b.student.room_no);
      }

      // Stable secondary sorting by student name then id
      if (cmp === 0) {
        cmp = (a.student.name || '').localeCompare(b.student.name || '');
      }
      if (cmp === 0) {
        cmp = (a.student.id || '').localeCompare(b.student.id || '');
      }

      return sortOrder === 'asc' ? cmp : -cmp;
    });
  }, [filteredRecords, sortField, sortOrder]);

  // Top 6 KPI summary calculations (prefer authoritative server summary over paginated row slice)
  const localTotalExpectedMonth = useMemo(() => students.reduce((s, x) => s + (x.fees || 0), 0), [students]);

  const localThisMonthCollection = useMemo(() => {
    const mS = startOfMonth(new Date());
    const mE = endOfMonth(new Date());
    return payments
      .filter((p) => {
        try {
          return isWithinInterval(parseISO(p.payment_date), { start: mS, end: mE });
        } catch {
          return false;
        }
      })
      .reduce((s, p) => s + Number(p.amount || 0) + Number(p.security_deposit || 0), 0);
  }, [payments]);

  const localTotalPending = useMemo(() => records.reduce((s, r) => s + r.totalDue, 0), [records]);

  const localOverdueAmount = useMemo(() => {
    return records
      .filter((r) => r.status === 'overdue')
      .reduce((s, r) => s + (r.totalDue || 0), 0);
  }, [records]);

  const localUpcomingAmount = useMemo(() => {
    return records
      .filter((r) => r.status === 'upcoming')
      .reduce((s, r) => s + (r.totalDue || 0), 0);
  }, [records]);

  const totalExpectedMonth = serverSummary?.totalExpected ?? localTotalExpectedMonth;
  const thisMonthCollection = serverSummary?.totalCollected ?? localThisMonthCollection;
  const totalPending = serverSummary?.totalPending ?? localTotalPending;
  const overdueAmount = serverSummary?.overdueAmount ?? localOverdueAmount;
  const upcomingAmount = serverSummary?.upcomingAmount ?? localUpcomingAmount;
  const displayTotalStudents = serverSummary?.totalStudents ?? (totalStudents || students.length);

  const collectionRate = useMemo(() => {
    if (serverSummary?.collectionRate !== undefined && serverSummary?.collectionRate !== null) {
      return serverSummary.collectionRate;
    }
    if (!totalExpectedMonth || totalExpectedMonth === 0) return 0;
    const rate = (thisMonthCollection / totalExpectedMonth) * 100;
    return Math.min(100, Math.round(rate * 10) / 10);
  }, [serverSummary?.collectionRate, thisMonthCollection, totalExpectedMonth]);

  const paidCount = useMemo(
    () => serverSummary?.paidCount ?? records.filter((r) => r.status === 'paid').length,
    [serverSummary?.paidCount, records]
  );
  const pendingCount = useMemo(
    () => serverSummary?.pendingCount ?? records.filter((r) => r.status === 'pending').length,
    [serverSummary?.pendingCount, records]
  );
  const overdueCount = useMemo(
    () => serverSummary?.overdueCount ?? records.filter((r) => r.status === 'overdue').length,
    [serverSummary?.overdueCount, records]
  );
  const upcomingCount = useMemo(
    () => serverSummary?.upcomingCount ?? records.filter((r) => r.status === 'upcoming').length,
    [serverSummary?.upcomingCount, records]
  );

  // Open Collect Payment dialog with authoritative dynamic calculation
  const openCollect = useCallback(async (s: Student, monthToSelect?: string) => {
    setSelectedStudent(s);
    const targetMonth = monthToSelect || selectedMonth;
    const monthly = s.fees || 0;

    let lateFee = 0;
    let depositDue = 0;
    let outstandingAmount = monthly;

    try {
      const calcRes = await feeService.calculatePayableFee({
        studentId: s.id,
        feeMonth: targetMonth,
      });
      if (calcRes.success && calcRes.data) {
        const c = calcRes.data;
        const isSettled = c.status === 'paid';
        outstandingAmount = isSettled ? 0 : (c.outstandingAmount > 0 ? c.outstandingAmount : c.baseFee);
        lateFee = isSettled ? 0 : (c.applicableLateFee || 0);
        depositDue = c.depositDue || 0;
      }
    } catch {
      let dDate: Date | null = null;
      const cf = (feesByStudent.get(s.id) || []).find((f) => f.month === targetMonth);
      if (cf?.due_date) {
        dDate = new Date(cf.due_date);
      } else if (s.start_date) {
        try {
          const joinD = new Date(s.start_date);
          const selD = new Date(`01 ${targetMonth}`);
          if (!isNaN(joinD.getTime()) && !isNaN(selD.getTime())) {
            const y = selD.getFullYear();
            const m = selD.getMonth();
            const maxD = new Date(y, m + 1, 0).getDate();
            dDate = new Date(y, m, Math.min(joinD.getDate(), maxD));
          }
        } catch {
          // fallback
        }
      }
      if (dDate) {
        const overdue = differenceInDays(new Date(), dDate);
        lateFee = overdue > gracePeriodSetting ? (overdue - gracePeriodSetting) * lateFeeSetting : 0;
      }
    }

    const initialReceived = Math.max(0, outstandingAmount + lateFee + depositDue);

    setPaymentInitialValues({
      pMonth: targetMonth,
      pAmount: outstandingAmount,
      pLateFee: lateFee,
      pDiscount: 0,
      pDeposit: depositDue,
      pReceived: initialReceived,
      pMode: 'upi',
      pNotes: '',
    });
    setShowPaymentDialog(true);
  }, [selectedMonth, feesByStudent, gracePeriodSetting, lateFeeSetting]);

  // Deep-link integration from alerts & dashboard cards
  const alertStudentId = searchParams.get('studentId');
  const alertAction = searchParams.get('action');
  const alertMonth = searchParams.get('month');

  useEffect(() => {
    if (alertStudentId && alertAction === 'collect' && students.length > 0) {
      const target = students.find((s) => s.id === alertStudentId);
      if (target) {
        const monthToUse = alertMonth || selectedMonth;
        const existingFee = fees.find((f) => f.student_id === target.id && f.month === monthToUse);
        if (existingFee && existingFee.status === 'paid') {
          toast.info(`Notice: ${target.name}'s fee for ${monthToUse} is already paid.`);
        }
        openCollect(target, monthToUse);
        // Clear query parameters from URL to prevent duplicate modal trigger on refresh
        const newParams = new URLSearchParams(searchParams);
        newParams.delete('action');
        setSearchParams(newParams, { replace: true });
      } else if (!loading) {
        toast.error('Student record referenced in alert could not be found in current branch.');
      }
    }
  }, [alertStudentId, alertAction, alertMonth, students, fees, loading, openCollect, searchParams, selectedMonth, setSearchParams]);

  const openProfile = (s: Student) => {
    setSelectedStudent(s);
    setShowProfileDialog(true);
  };

  const handleSubmitPayment = async (form: PaymentFormState) => {
    if (!selectedStudent) return;
    if (form.pReceived <= 0) {
      toast.error('Enter amount received');
      throw new Error('Invalid amount');
    }

    try {
      const res = await api.post('/fees/collect', {
        studentId: selectedStudent.id,
        hostel: selectedHostel,
        month: form.pMonth,
        amount: form.pAmount,
        lateFee: form.pLateFee,
        discount: form.pDiscount,
        securityDeposit: form.pDeposit,
        receivedAmount: form.pReceived,
        paymentMode: form.pMode,
        notes: form.pNotes,
      });

      if (res.data?.success) {
        toast.success('Payment recorded successfully');
        setShowPaymentDialog(false);
        fetchData();

        const data = res.data.data;
        if (data?.feeReceipt || data?.depositReceipt) {
          setPaymentReceipts({
            feeReceipt: data.feeReceipt || null,
            depositReceipt: data.depositReceipt || null,
          });
          setShowReceiptsModal(true);
        }
      }
    } catch (e: unknown) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : 'Failed to record payment');
      throw e; // re-throw so dialog can reset submitting state
    }
  };

  const downloadHistoryForStudent = async (s: Student) => {
    const studentPayments = paymentsByStudent.get(s.id) || [];
    if (studentPayments.length === 0) {
      toast.error(`No payment receipts found for ${s.name}`);
      return;
    }
    const data: HistoryReceiptData = {
      student_name: s.name,
      username: s.username,
      room_no: s.room_no,
      hostel: selectedHostel,
      payments: studentPayments,
    };
    await downloadHistoryReceipt(data);
  };

  const exportXLS = async () => {
    const XLSX = await import('xlsx');
    const uniqueMonths = Array.from(new Set(payments.map((p) => p.month))).filter(Boolean);
    uniqueMonths.sort((a, b) => new Date(`1 ${a}`).getTime() - new Date(`1 ${b}`).getTime());

    const headers = [
      'Name',
      'User ID',
      'Room',
      'Monthly Fee (₹)',
      'Pending Due (₹)',
      'Total Paid Till Date (₹)',
      'Security Deposit (₹)',
      'Status',
      'Valid Till',
      'Parent Phone',
      ...uniqueMonths,
    ];

    const rows = filteredRecords.map((r) => {
      const studentPayments = paymentsByStudent.get(r.student.id) || [];
      const totalPaid = studentPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

      const studentDeposit = depositByStudent.get(r.student.id);
      const depositAmount = studentDeposit ? Number(studentDeposit.amount) : 0;

      const rowData = [
        r.student.name,
        r.student.username,
        r.student.room_no || '',
        r.student.fees || 0,
        r.pending,
        totalPaid,
        depositAmount,
        r.status,
        r.student.valid_date ? format(parseISO(r.student.valid_date), 'dd MMM yyyy') : '',
        r.student.parent_phone || '',
      ];

      uniqueMonths.forEach((month) => {
        const monthTotal = studentPayments
          .filter((p) => p.month === month)
          .reduce((sum, p) => sum + Number(p.amount || 0), 0);
        rowData.push(monthTotal || 0);
      });

      return rowData;
    });

    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Fee Records');

    XLSX.writeFile(workbook, `fee-report-${selectedHostel}-${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
    toast.success('Report exported to Excel with monthly details');
  };

  if (loading) {
    return (
      <div className="py-8">
        <InlineSkeletonList rows={6} />
      </div>
    );
  }

  const selectedStudentPayments = selectedStudent
    ? paymentsByStudent.get(selectedStudent.id) || []
    : [];
  const selectedStudentFees = selectedStudent
    ? feesByStudent.get(selectedStudent.id) || []
    : [];
  const selectedStudentDeposit = selectedStudent
    ? depositByStudent.get(selectedStudent.id)
    : undefined;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* 6 Top KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* Card 1: Total Students */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm hover:border-primary/40 transition-all duration-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-muted-foreground">Total Students</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-foreground font-mono">
              {displayTotalStudents}
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">100% Occupied</p>
          </div>
        </div>

        {/* Card 2: Fees Collected */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm hover:border-primary/40 transition-all duration-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-muted-foreground">Fees Collected</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-emerald-400 font-mono">
              ₹{thisMonthCollection.toLocaleString('en-IN')}
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">This Month</p>
          </div>
        </div>

        {/* Card 3: Pending Amount */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm hover:border-primary/40 transition-all duration-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-muted-foreground">Pending Amount</span>
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-rose-400 font-mono">
              ₹{totalPending.toLocaleString('en-IN')}
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">This Month</p>
          </div>
        </div>

        {/* Card 4: Overdue Amount */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm hover:border-primary/40 transition-all duration-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-muted-foreground">Overdue Amount</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-amber-400 font-mono">
              ₹{overdueAmount.toLocaleString('en-IN')}
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">Overdue</p>
          </div>
        </div>

        {/* Card 5: Upcoming Amount */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm hover:border-primary/40 transition-all duration-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-muted-foreground">Upcoming Amount</span>
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-blue-400 font-mono">
              ₹{upcomingAmount.toLocaleString('en-IN')}
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">Next 7 Days</p>
          </div>
        </div>

        {/* Card 6: Collection Rate */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm hover:border-primary/40 transition-all duration-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-muted-foreground">Collection Rate</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div>
            <h3 className="text-xl sm:text-2xl font-extrabold text-foreground font-mono">
              {collectionRate}%
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">This Month</p>
          </div>
        </div>
      </div>

      {/* Status Legend & View Switcher Bar */}
      <div className="bg-card/70 border border-border/70 rounded-2xl p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 backdrop-blur-sm shadow-sm">
        {/* Left: Status Legend Indicators */}
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap text-xs font-medium text-foreground">
          <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-xl">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-emerald-500/40" />
            <span>Paid ({paidCount})</span>
          </div>

          <div className="flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/20 px-2.5 py-1 rounded-xl">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-rose-500/40" />
            <span>Pending ({pendingCount})</span>
          </div>

          <div className="flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-xl">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-amber-500/40" />
            <span>Overdue ({overdueCount})</span>
          </div>

          <div className="flex items-center gap-1.5 bg-blue-500/10 border border-blue-500/20 px-2.5 py-1 rounded-xl">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-2 ring-blue-500/40" />
            <span>Upcoming ({upcomingCount})</span>
          </div>
        </div>

        {/* Right: Total Counter + Grid/List Switcher */}
        <div className="flex items-center gap-3 self-end lg:self-center">
          <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">
            Total: <strong className="text-foreground">{filteredRecords.length} Students</strong>
          </span>

          <div className="bg-secondary/80 border border-border p-0.5 rounded-xl flex items-center shrink-0">
            <button
              onClick={() => setViewMode('grid')}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200',
                viewMode === 'grid'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Grid</span>
            </button>

            <button
              onClick={() => setViewMode('list')}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200',
                viewMode === 'list'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Action Controls Bar */}
      <Card className="bg-card border-border shadow-sm">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col sm:flex-row flex-wrap gap-3 items-stretch sm:items-center">
            {/* Search Input */}
            <div className="flex-1 min-w-[200px] relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search student by name, room, User ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-10 rounded-xl bg-background"
              />
            </div>

            {/* Month Filter */}
            <Select
              value={selectedMonth}
              onValueChange={(value) => {
                setSelectedMonth(value);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="w-[170px] h-10 rounded-xl bg-background">
                <Calendar className="w-4 h-4 mr-2 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_OPTIONS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Status Filter */}
            <Select
              value={filterStatus}
              onValueChange={(value) => {
                setFilterStatus(value);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="w-[150px] h-10 rounded-xl bg-background">
                <Filter className="w-4 h-4 mr-2 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
                <SelectItem value="upcoming">Upcoming</SelectItem>
              </SelectContent>
            </Select>

            {/* Export & Alerts Buttons */}
            <Button variant="outline" onClick={exportXLS} className="h-10 rounded-xl border-border hover:bg-secondary">
              <Download className="w-4 h-4 mr-1.5 text-muted-foreground" />
              Export XLS
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate('/admin/alerts')}
              className="h-10 rounded-xl border-border hover:bg-secondary"
            >
              <AlertCircle className="w-4 h-4 mr-1.5 text-amber-500" />
              Alerts
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main View: Grid Matrix or Table List */}
      {viewMode === 'grid' ? (
        <StudentFeeMatrix
          records={filteredRecords}
          onSelectStudent={openProfile}
          selectedMonth={selectedMonth}
        />
      ) : (
        <>
          {/* Desktop Table View */}
          <Card className="bg-card border-border overflow-hidden hidden md:block rounded-2xl shadow-sm">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-secondary/40 border-border">
                    <TableHead
                      onClick={() => handleSort('room')}
                      className="cursor-pointer select-none text-foreground font-bold hover:text-primary transition-colors py-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Room No.</span>
                        {sortField === 'room' ? (
                          sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-primary" /> : <ArrowDown className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-muted-foreground/50 opacity-60" />
                        )}
                      </div>
                    </TableHead>

                    <TableHead
                      onClick={() => handleSort('name')}
                      className="cursor-pointer select-none text-foreground font-bold hover:text-primary transition-colors py-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Student</span>
                        {sortField === 'name' ? (
                          sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-primary" /> : <ArrowDown className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-muted-foreground/50 opacity-60" />
                        )}
                      </div>
                    </TableHead>

                    <TableHead className="text-foreground font-bold py-3">Fee Month</TableHead>

                    <TableHead
                      onClick={() => handleSort('monthlyFee')}
                      className="cursor-pointer select-none text-foreground font-bold hover:text-primary transition-colors py-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Monthly Fee</span>
                        {sortField === 'monthlyFee' ? (
                          sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-primary" /> : <ArrowDown className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-muted-foreground/50 opacity-60" />
                        )}
                      </div>
                    </TableHead>

                    <TableHead
                      onClick={() => handleSort('lateFee')}
                      className="cursor-pointer select-none text-foreground font-bold hover:text-primary transition-colors py-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Late Fee</span>
                        {sortField === 'lateFee' ? (
                          sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-primary" /> : <ArrowDown className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-muted-foreground/50 opacity-60" />
                        )}
                      </div>
                    </TableHead>

                    <TableHead
                      onClick={() => handleSort('depositDue')}
                      className="cursor-pointer select-none text-foreground font-bold hover:text-primary transition-colors py-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Security Deposit Due (One-Time)</span>
                        {sortField === 'depositDue' ? (
                          sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-primary" /> : <ArrowDown className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-muted-foreground/50 opacity-60" />
                        )}
                      </div>
                    </TableHead>

                    <TableHead
                      onClick={() => handleSort('totalDue')}
                      className="cursor-pointer select-none text-foreground font-bold hover:text-primary transition-colors py-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Total Due</span>
                        {sortField === 'totalDue' ? (
                          sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-primary" /> : <ArrowDown className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-muted-foreground/50 opacity-60" />
                        )}
                      </div>
                    </TableHead>

                    <TableHead
                      onClick={() => handleSort('dueDate')}
                      className="cursor-pointer select-none text-foreground font-bold hover:text-primary transition-colors py-3 hidden lg:table-cell"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Due Date</span>
                        {sortField === 'dueDate' ? (
                          sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-primary" /> : <ArrowDown className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-muted-foreground/50 opacity-60" />
                        )}
                      </div>
                    </TableHead>

                    <TableHead
                      onClick={() => handleSort('status')}
                      className="cursor-pointer select-none text-foreground font-bold hover:text-primary transition-colors py-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Status</span>
                        {sortField === 'status' ? (
                          sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-primary" /> : <ArrowDown className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-muted-foreground/50 opacity-60" />
                        )}
                      </div>
                    </TableHead>

                    <TableHead className="text-foreground font-bold text-right py-3">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedRecords.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center py-10 text-muted-foreground">
                        No student fee records found matching your filters.
                      </TableCell>
                    </TableRow>
                  ) : (
                    sortedRecords.map((r) => {
                      const s = r.student;
                      let badge = (
                        <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30">Paid</Badge>
                      );
                      if (r.status === 'pending') {
                        badge = <Badge className="bg-rose-500/20 text-rose-400 border-rose-500/30">Pending</Badge>;
                      } else if (r.status === 'overdue') {
                        badge = <Badge className="bg-amber-500/20 text-amber-400 border-amber-500/30">Overdue</Badge>;
                      } else if (r.status === 'upcoming') {
                        badge = <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30">Upcoming</Badge>;
                      }

                      return (
                        <TableRow key={s.id} className="border-border/60 hover:bg-secondary/30 transition-colors">
                          <TableCell className="font-mono text-xs font-bold text-primary">
                            {s.room_no || 'N/A'}
                          </TableCell>
                          <TableCell className="font-semibold text-foreground">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary text-xs font-bold shrink-0 overflow-hidden">
                                {s.profile_photo ? (
                                  <img
                                    src={getAvatarUrl(s.profile_photo, 64)}
                                    alt={s.name}
                                    width={32}
                                    height={32}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  s.name.substring(0, 2).toUpperCase()
                                )}
                              </div>
                              <div>
                                <p className="leading-snug">{s.name}</p>
                                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono font-normal">
                                  <span>@{s.username}</span>
                                  {s.start_date && (
                                    <span>• Joined: {formatDateDMY(s.start_date)}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs font-medium">
                            {selectedMonth}
                          </TableCell>
                          <TableCell className="text-foreground font-mono font-bold">
                            ₹{(s.fees || 0).toLocaleString('en-IN')}
                          </TableCell>
                          <TableCell className={cn('font-mono font-bold text-xs', (r.lateFee || 0) > 0 ? 'text-amber-400' : 'text-muted-foreground')}>
                            {(r.lateFee || 0) > 0 ? `₹${(r.lateFee || 0).toLocaleString('en-IN')}` : '₹0'}
                          </TableCell>
                          <TableCell className={cn('font-mono font-bold text-xs', (r.depositDue || 0) > 0 ? 'text-blue-400' : 'text-muted-foreground')}>
                            {(r.depositDue || 0) > 0 ? `₹${(r.depositDue || 0).toLocaleString('en-IN')}` : '₹0'}
                          </TableCell>
                          <TableCell className={cn('font-mono font-bold', (r.totalDue || 0) > 0 ? 'text-rose-400' : 'text-emerald-400')}>
                            ₹{(r.totalDue || 0).toLocaleString('en-IN')}
                          </TableCell>
                          <TableCell className="text-muted-foreground font-mono text-xs hidden lg:table-cell">
                            {r.dueDate ? formatDateDMY(r.dueDate) : 'N/A'}
                          </TableCell>
                          <TableCell>{badge}</TableCell>
                          <TableCell className="text-right space-x-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Download Receipt"
                              onClick={() => downloadHistoryForStudent(s)}
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-primary rounded-lg"
                            >
                              <Printer className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Send Fee Statement Email"
                              disabled={emailingStudentId === s.id}
                              onClick={() => handleSendEmail(s)}
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-emerald-400 hover:bg-emerald-500/10 rounded-lg"
                            >
                              <Mail className={cn("w-4 h-4", emailingStudentId === s.id && "animate-spin text-emerald-400")} />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openProfile(s)}
                              className="h-8 text-xs rounded-xl border-border"
                            >
                              <User className="w-3.5 h-3.5 mr-1" />
                              Profile
                            </Button>
                            {r.totalDue > 0 && r.status !== 'paid' && (
                              <Button
                                size="sm"
                                onClick={() => openCollect(s)}
                                className="h-8 text-xs rounded-xl shadow-sm"
                              >
                                <Plus className="w-3.5 h-3.5 mr-1" />
                                Collect
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>

          {/* Mobile List Cards */}
          <div className="md:hidden space-y-3">
            {sortedRecords.map((r) => {
              const s = r.student;
              let badge = (
                <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30">Paid</Badge>
              );
              if (r.status === 'pending') {
                badge = <Badge className="bg-rose-500/20 text-rose-400 border-rose-500/30">Pending</Badge>;
              } else if (r.status === 'overdue') {
                badge = <Badge className="bg-amber-500/20 text-amber-400 border-amber-500/30">Overdue</Badge>;
              } else if (r.status === 'upcoming') {
                badge = <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30">Upcoming</Badge>;
              }

              return (
                <Card key={s.id} className="bg-card border-border rounded-2xl shadow-sm">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary text-xs font-bold shrink-0 overflow-hidden">
                          {s.profile_photo ? (
                            <img
                              src={getAvatarUrl(s.profile_photo, 72)}
                              alt={s.name}
                              width={36}
                              height={36}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            s.name.substring(0, 2).toUpperCase()
                          )}
                        </div>
                        <div>
                          <p className="font-semibold text-foreground text-sm">{s.name}</p>
                          <p className="text-xs text-muted-foreground font-mono">
                            Room {s.room_no || 'N/A'} • @{s.username}
                          </p>
                        </div>
                      </div>
                      {badge}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-secondary/30 p-2.5 rounded-xl">
                      <div>
                        <p className="text-muted-foreground">Monthly Rent</p>
                        <p className="text-foreground font-mono font-bold">
                          ₹{(s.fees || 0).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Late Fee</p>
                        <p className={cn('font-mono font-bold', (r.lateFee || 0) > 0 ? 'text-amber-400' : 'text-muted-foreground')}>
                          {(r.lateFee || 0) > 0 ? `₹${(r.lateFee || 0).toLocaleString('en-IN')}` : '₹0'}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Deposit Due</p>
                        <p className={cn('font-mono font-bold', (r.depositDue || 0) > 0 ? 'text-blue-400' : 'text-muted-foreground')}>
                          {(r.depositDue || 0) > 0 ? `₹${(r.depositDue || 0).toLocaleString('en-IN')}` : '₹0'}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Total Due</p>
                        <p className={cn('font-mono font-bold', (r.totalDue || 0) > 0 ? 'text-rose-400' : 'text-emerald-400')}>
                          ₹{(r.totalDue || 0).toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-1.5 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 h-8 text-xs rounded-xl border-border"
                        onClick={() => downloadHistoryForStudent(s)}
                      >
                        <Printer className="w-3.5 h-3.5 mr-1 text-primary" />
                        Receipt
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 h-8 text-xs rounded-xl border-border text-foreground hover:bg-secondary"
                        disabled={emailingStudentId === s.id}
                        onClick={() => handleSendEmail(s)}
                      >
                        <Mail className={cn("w-3.5 h-3.5 mr-1 text-emerald-400", emailingStudentId === s.id && "animate-spin")} />
                        {emailingStudentId === s.id ? 'Sending...' : 'Email'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 h-8 text-xs rounded-xl border-border"
                        onClick={() => openProfile(s)}
                      >
                        <User className="w-3.5 h-3.5 mr-1" />
                        Profile
                      </Button>
                      {r.totalDue > 0 && r.status !== 'paid' && (
                        <Button
                          size="sm"
                          className="flex-1 h-8 text-xs rounded-xl shadow-sm"
                          onClick={() => openCollect(s)}
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" />
                          Collect
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="mt-6 flex justify-center">
              <Pagination>
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                    />
                  </PaginationItem>
                  <PaginationItem>
                    <span className="text-sm px-4 text-muted-foreground">
                      Page {currentPage} of {totalPages}
                    </span>
                  </PaginationItem>
                  <PaginationItem>
                    <PaginationNext
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className={currentPage === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}
        </>
      )}

      {/* Collect Payment Dialog */}
      <CollectPaymentDialog
        open={showPaymentDialog}
        onOpenChange={setShowPaymentDialog}
        selectedStudent={selectedStudent}
        initialValues={paymentInitialValues}
        monthOptions={MONTH_OPTIONS}
        onSubmit={handleSubmitPayment}
      />

      {/* Expanded Student Profile & Payment History Modal */}
      <StudentProfileHistory
        open={showProfileDialog}
        onOpenChange={setShowProfileDialog}
        selectedStudent={selectedStudent}
        allStudents={students}
        selectedStudentDeposit={selectedStudentDeposit}
        selectedStudentFees={selectedStudentFees}
        selectedStudentPayments={selectedStudentPayments}
        downloadHistoryForStudent={downloadHistoryForStudent}
        openCollect={openCollect}
        onSelectAnotherStudent={openProfile}
      />

      {/* Receipts Success Modal: Separate Fee & Deposit Receipts */}
      <ReceiptsSuccessModal
        open={showReceiptsModal}
        onOpenChange={setShowReceiptsModal}
        title="Fee Collection Recorded"
        subtitle="Receipts generated successfully. You can download or print each document."
        feeReceipt={paymentReceipts?.feeReceipt}
        depositReceipt={paymentReceipts?.depositReceipt}
      />
    </div>
  );
}
