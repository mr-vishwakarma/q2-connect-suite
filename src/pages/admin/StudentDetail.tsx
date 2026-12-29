import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'react-toastify';
import {
  ArrowLeft,
  AlertCircle,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  GraduationCap,
  History,
  Home,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  Users,
  Activity,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { studentService } from '@/services/api/student.service';
import type { StudentFeeSummaryData } from '@/services/api/fee.service';
import type {
  StudentActivityType,
  StudentDetailResponseData,
  StudentPolicyAcceptancesData,
  StudentResidencyStatus,
} from '@/types';
import { cn } from '@/lib/utils';
import { getAvatarUrl } from '@/utils/imageUtils';
import { formatDateDMY, formatDateTimeSafe } from '@/utils/dateUtils';
import { getErrorMessage } from '@/utils/errorHandling';
import { formatINRWithMask, isWardenOnlyRole } from '@/utils/financialMask';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { StudentCustomResponsesViewer } from '@/components/registration/DynamicRegistrationRenderer';
import { EditStudentDialog, type EditStudentFormState } from './components/EditStudentDialog';

type DetailTab =
  | 'personal'
  | 'guardian'
  | 'academic'
  | 'hostel'
  | 'fees'
  | 'registration'
  | 'documents'
  | 'activity';

interface FeeRow {
  _id: string;
  month: string;
  amount: number;
  paidAmount: number;
  lateFee: number;
  discount: number;
  status: 'paid' | 'unpaid' | 'partial';
  dueDate?: string | null;
  paidDate?: string | null;
  paymentMode?: string | null;
  receiptNo?: string | null;
}

interface PaymentRow {
  _id: string;
  receiptNo: string;
  amount: number;
  lateFee: number;
  discount: number;
  securityDeposit: number;
  paymentMode: string;
  paymentDate: string;
  month: string;
  adminName?: string | null;
  notes?: string | null;
}

interface DepositRow {
  _id: string;
  receiptNo?: string;
  amount: number;
  paidAmount: number;
  status: string;
  paymentMode?: string;
  collectedDate?: string;
  refundDate?: string;
  notes?: string;
}

interface ActivityRecord {
  _id: string;
  title?: string;
  description?: string;
  status?: string;
  adminReply?: string;
  adminMessage?: string;
  reason?: string;
  leavingDate?: string;
  returnDate?: string;
  date?: string;
  timeSlot?: string;
  machineNumber?: number;
  notes?: string;
  action?: string;
  actorName?: string;
  actorRole?: string;
  result?: string;
  timestamp?: string;
  createdAt?: string;
}

const ACTIVITY_TYPES: Array<{ value: StudentActivityType; label: string }> = [
  { value: 'complaints', label: 'Complaints' },
  { value: 'suggestions', label: 'Suggestions' },
  { value: 'leave', label: 'Leave / Mess Off' },
  { value: 'attendance', label: 'Attendance' },
  { value: 'laundry', label: 'Laundry' },
  { value: 'audit', label: 'Audit Log' },
];

function getResidencyBadge(status?: StudentResidencyStatus) {
  switch (status) {
    case 'FORMER_RESIDENT':
      return { label: 'Former Resident', className: 'bg-secondary text-muted-foreground border-border' };
    case 'SUSPENDED':
      return { label: 'Suspended', className: 'bg-destructive/15 text-destructive border-destructive/30' };
    case 'ALUMNI':
      return { label: 'Alumni', className: 'bg-blue-500/15 text-blue-400 border-blue-500/30' };
    default:
      return { label: 'Active Resident', className: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' };
  }
}

function getProfileBadge(status?: string, pct?: number) {
  switch (status) {
    case 'SUBMITTED':
      return { label: 'Profile Complete', className: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' };
    case 'IN_PROGRESS':
      return { label: `In Progress (${pct ?? 0}%)`, className: 'bg-amber-500/15 text-amber-400 border-amber-500/30' };
    case 'PENDING':
      return { label: 'Profile Pending', className: 'bg-primary/15 text-primary border-primary/30' };
    case 'NEEDS_UPDATE':
      return { label: 'Needs Update', className: 'bg-rose-500/15 text-rose-400 border-rose-500/30' };
    default:
      return { label: 'Profile N/A', className: 'bg-secondary text-muted-foreground border-border' };
  }
}

function getStatusPillClass(status?: string) {
  const s = (status || '').toLowerCase();
  if (['paid', 'collected', 'approved', 'resolved', 'implemented', 'present', 'completed', 'success'].includes(s)) {
    return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  }
  if (['partial', 'pending', 'in_progress', 'reviewed', 'booked', 'mess_off', 'held'].includes(s)) {
    return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  }
  if (['unpaid', 'rejected', 'absent', 'cancelled', 'forfeited', 'failure', 'denied'].includes(s)) {
    return 'bg-destructive/15 text-destructive border-destructive/30';
  }
  return 'bg-secondary text-muted-foreground border-border';
}

function formatINR(value?: number | null, masked = false) {
  return formatINRWithMask(value, masked);
}

function FieldRow({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="p-3 rounded-lg bg-secondary/25 border border-border/60 space-y-1 min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <div className={cn('text-sm font-medium text-foreground break-words', mono && 'font-mono text-xs sm:text-sm')}>
        {value === null || value === undefined || value === '' ? '—' : value}
      </div>
    </div>
  );
}

function EmptyState({ icon: Icon, title, description }: { icon: React.ComponentType<{ className?: string }>; title: string; description: string }) {
  return (
    <div className="py-10 px-4 text-center rounded-xl border border-dashed border-border bg-secondary/10 space-y-2">
      <Icon className="w-8 h-8 text-muted-foreground mx-auto opacity-80" />
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="text-xs text-muted-foreground max-w-md mx-auto">{description}</p>
    </div>
  );
}

export default function StudentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAdmin, isWarden, loading: authLoading } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const isWardenOnly = isWardenOnlyRole(user, isAdmin, isWarden);
  const displayINR = (val?: number | null) => formatINR(val, isWardenOnly);

  const [activeTab, setActiveTab] = useState<DetailTab>('personal');
  const [detail, setDetail] = useState<StudentDetailResponseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  // Lazy tab states
  const [feeSummary, setFeeSummary] = useState<StudentFeeSummaryData | null>(null);
  const [feesList, setFeesList] = useState<FeeRow[]>([]);
  const [paymentsList, setPaymentsList] = useState<PaymentRow[]>([]);
  const [depositsList, setDepositsList] = useState<DepositRow[]>([]);
  const [feesLoading, setFeesLoading] = useState(false);
  const [feesLoaded, setFeesLoaded] = useState(false);
  const [feesError, setFeesError] = useState<string | null>(null);
  const [feeSubTab, setFeeSubTab] = useState<'ledger' | 'payments' | 'deposits'>('ledger');

  const [policyData, setPolicyData] = useState<StudentPolicyAcceptancesData | null>(null);
  const [policyLoading, setPolicyLoading] = useState(false);
  const [policyLoaded, setPolicyLoaded] = useState(false);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const [activityType, setActivityType] = useState<StudentActivityType>('complaints');
  const [activityPage, setActivityPage] = useState(1);
  const [activityTotal, setActivityTotal] = useState(0);
  const [activityTotalPages, setActivityTotalPages] = useState(1);
  const [activityItems, setActivityItems] = useState<ActivityRecord[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);

  // Admin action states
  const [resendingInvite, setResendingInvite] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editForm, setEditForm] = useState<EditStudentFormState>({
    name: '',
    room_no: '',
    floor: '',
    fees: '',
    username: '',
    email: '',
    phone: '',
    address: '',
    dob: '',
    course: '',
    yearSemester: '',
    status: 'ACTIVE',
    guardianName: '',
    guardianRelationship: '',
    guardianPhone: '',
    guardianAlternatePhone: '',
    guardianEmail: '',
    roomChangeReason: '',
    startDate: undefined,
    endDate: undefined,
  });

  useEffect(() => {
    if (!authLoading && (!user || !hasStaffAccess)) {
      navigate('/login?role=admin');
    }
  }, [authLoading, user, hasStaffAccess, navigate]);

  const fetchDetail = useCallback(async (signal?: AbortSignal) => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      const res = await studentService.getStudentDetail(id, { signal });
      if (res?.success && res.data) {
        setDetail(res.data);
      } else {
        setError({ message: res?.message || 'Unable to load student profile.' });
      }
    } catch (err: unknown) {
      const e = err as { name?: string; code?: string; response?: { status?: number } };
      if (e?.name === 'CanceledError' || e?.code === 'ERR_CANCELED') return;
      setError({
        status: e?.response?.status,
        message: getErrorMessage(err, 'Failed to load student profile.'),
      });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id || !user || !hasStaffAccess) return;
    // Reset lazy tab caches when switching student IDs (e.g. clicking a roommate)
    setFeesLoaded(false);
    setFeeSummary(null);
    setFeesList([]);
    setPaymentsList([]);
    setDepositsList([]);
    setPolicyLoaded(false);
    setPolicyData(null);
    setActivityItems([]);
    setActivityPage(1);

    const controller = new AbortController();
    fetchDetail(controller.signal);
    return () => controller.abort();
  }, [id, user, hasStaffAccess, fetchDetail]);

  const fetchFeesBundle = useCallback(async () => {
    if (!id) return;
    try {
      setFeesLoading(true);
      setFeesError(null);
      const [summaryRes, feesRes, paymentsRes, depositsRes] = await Promise.all([
        api.get('/fees/student-summary', { params: { studentId: id } }),
        api.get('/fees', { params: { studentId: id, limit: 50 } }),
        api.get('/fees/payments', { params: { studentId: id, limit: 50 } }),
        api.get('/fees/deposits', { params: { studentId: id, limit: 50 } }),
      ]);
      if (summaryRes.data?.success) setFeeSummary(summaryRes.data.data);
      setFeesList(Array.isArray(feesRes.data?.data) ? feesRes.data.data : []);
      setPaymentsList(Array.isArray(paymentsRes.data?.data) ? paymentsRes.data.data : []);
      setDepositsList(Array.isArray(depositsRes.data?.data) ? depositsRes.data.data : []);
      setFeesLoaded(true);
    } catch (err: unknown) {
      setFeesError(getErrorMessage(err, 'Failed to load fee & payment records.'));
    } finally {
      setFeesLoading(false);
    }
  }, [id]);

  const fetchPolicies = useCallback(async () => {
    if (!id) return;
    try {
      setPolicyLoading(true);
      setPolicyError(null);
      const res = await studentService.getStudentPolicyAcceptances(id);
      if (res?.success && res.data) {
        setPolicyData(res.data);
        setPolicyLoaded(true);
      } else {
        setPolicyError(res?.message || 'Failed to load policy acceptances.');
      }
    } catch (err: unknown) {
      setPolicyError(getErrorMessage(err, 'Failed to load policy acceptances.'));
    } finally {
      setPolicyLoading(false);
    }
  }, [id]);

  const fetchActivity = useCallback(async () => {
    if (!id) return;
    try {
      setActivityLoading(true);
      setActivityError(null);
      const res = await studentService.getStudentActivity<ActivityRecord>(id, {
        type: activityType,
        page: activityPage,
        limit: 20,
      });
      if (res?.success) {
        setActivityItems(Array.isArray(res.data) ? res.data : []);
        setActivityTotal(typeof res.total === 'number' ? res.total : 0);
        setActivityTotalPages(Math.max(1, res.totalPages || 1));
      } else {
        setActivityError('Unable to load activity feed.');
      }
    } catch (err: unknown) {
      setActivityError(getErrorMessage(err, 'Failed to load activity records.'));
    } finally {
      setActivityLoading(false);
    }
  }, [id, activityType, activityPage]);

  useEffect(() => {
    if (activeTab === 'fees' && !feesLoaded && !feesLoading && detail) {
      fetchFeesBundle();
    }
    if (activeTab === 'documents' && !policyLoaded && !policyLoading && detail) {
      fetchPolicies();
    }
  }, [activeTab, feesLoaded, feesLoading, policyLoaded, policyLoading, detail, fetchFeesBundle, fetchPolicies]);

  useEffect(() => {
    if (activeTab === 'activity' && detail) {
      fetchActivity();
    }
  }, [activeTab, detail, fetchActivity]);

  const openEdit = () => {
    if (!detail?.student) return;
    const s = detail.student;
    setEditForm({
      name: s.name || '',
      room_no: s.roomNo || '',
      floor: s.floor || '',
      fees: s.fees !== undefined && s.fees !== null ? String(s.fees) : '',
      username: s.username || '',
      email: s.email || '',
      phone: s.phone || '',
      address: s.address || '',
      dob: s.dob ? String(s.dob).slice(0, 10) : '',
      course: s.course || s.courseDetails?.displayValue || '',
      yearSemester: s.yearSemester || '',
      status: s.status || 'ACTIVE',
      guardianName: s.guardian?.name || '',
      guardianRelationship: s.guardian?.relationship || 'Parent',
      guardianPhone: s.guardian?.phone || s.parentPhone || '',
      guardianAlternatePhone: s.guardian?.alternatePhone || '',
      guardianEmail: s.guardian?.email || '',
      roomChangeReason: '',
      startDate: s.startDate ? new Date(s.startDate) : undefined,
      endDate: s.validDate ? new Date(s.validDate) : undefined,
    });
    setIsEditOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      setIsSaving(true);
      await api.put(`/students/${id}`, {
        name: editForm.name,
        username: editForm.username.toLowerCase(),
        email: editForm.email || undefined,
        phone: editForm.phone || null,
        address: editForm.address || null,
        dob: editForm.dob || null,
        course: editForm.course || '',
        yearSemester: editForm.yearSemester || '',
        status: editForm.status || 'ACTIVE',
        roomNo: editForm.room_no || null,
        floor: editForm.floor || null,
        fees: parseFloat(editForm.fees) || 0,
        roomChangeReason: editForm.roomChangeReason || undefined,
        guardian: {
          name: editForm.guardianName || '',
          relationship: editForm.guardianRelationship || 'Parent',
          phone: editForm.guardianPhone || '',
          alternatePhone: editForm.guardianAlternatePhone || '',
          email: editForm.guardianEmail || '',
        },
        startDate: editForm.startDate ? format(editForm.startDate, 'yyyy-MM-dd') : null,
        validDate: editForm.endDate ? format(editForm.endDate, 'yyyy-MM-dd') : null,
      });
      toast.success('Student profile updated');
      setIsEditOpen(false);
      fetchDetail();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to update student profile'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleResendInvite = async () => {
    if (!id || !detail?.student) return;
    try {
      setResendingInvite(true);
      const res = await api.post(`/students/${id}/resend-invite`);
      if (res.data?.success) {
        toast.success(`Activation invite sent to ${detail.student.email || detail.student.username}`);
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to resend invitation'));
    } finally {
      setResendingInvite(false);
    }
  };

  const handleDeactivate = async () => {
    if (!id || !detail?.student) return;
    if (!confirm(`Deactivate ${detail.student.name}? Room occupancy will be released while preserving financial history.`)) {
      return;
    }
    try {
      await api.delete(`/students/${id}`);
      toast.success('Student deactivated successfully');
      fetchDetail();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to deactivate student'));
    }
  };

  if (authLoading || loading) {
    return (
      <div className="space-y-4 py-4">
        <div className="h-8 w-40 rounded-lg bg-secondary animate-pulse" />
        <div className="h-32 w-full rounded-2xl bg-card border border-border animate-pulse" />
        <InlineSkeletonList rows={5} />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4 py-6">
        <Button variant="ghost" size="sm" asChild className="gap-1.5 text-xs">
          <Link to="/admin/students">
            <ArrowLeft className="w-4 h-4" />
            Back to All Students
          </Link>
        </Button>
        <Card className="bg-card border-destructive/30">
          <CardContent className="py-12 text-center space-y-3">
            {error?.status === 403 ? (
              <ShieldAlert className="w-10 h-10 text-destructive mx-auto" />
            ) : (
              <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
            )}
            <h3 className="text-base font-bold text-foreground">
              {error?.status === 403
                ? 'Access Denied'
                : error?.status === 404
                  ? 'Student Not Found'
                  : 'Unable to Load Student Profile'}
            </h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {error?.message || 'The requested student record could not be loaded.'}
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => fetchDetail()} className="gap-1.5 text-xs">
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </Button>
              <Button size="sm" asChild className="text-xs">
                <Link to="/admin/students">Return to List</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { student, account, hostelInfo, room, roommates, roomHistory, policyAcceptedCount } = detail;
  const residencyBadge = getResidencyBadge(student.status);
  const profileBadge = getProfileBadge(student.profileCompletionStatus, student.profileCompletionPercentage);

  const stage1Snaps = (student.customFieldSnapshots || []).filter(
    (s) => (s.collectionStage || 'REGISTRATION') === 'REGISTRATION'
  );
  const stage2Snaps = (student.customFieldSnapshots || []).filter(
    (s) => s.collectionStage === 'PROFILE_COMPLETION'
  );
  const allFiles = student.customFieldFiles || [];
  const stage1Files = allFiles.filter((f) => (f.collectionStage || 'REGISTRATION') === 'REGISTRATION');
  const stage2Files = allFiles.filter((f) => f.collectionStage === 'PROFILE_COMPLETION');

  const acceptedVersionIds = new Set(
    (policyData?.acceptances || []).map((a) => String(a.versionId?._id || a.versionId || ''))
  );

  return (
    <div className="space-y-4 sm:space-y-6 pb-8">
      {/* Back breadcrumb */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <Button variant="ghost" size="sm" asChild className="gap-1.5 text-xs h-8 px-2">
          <Link to="/admin/students">
            <ArrowLeft className="w-4 h-4" />
            All Students
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            fetchDetail();
            if (feesLoaded) fetchFeesBundle();
            if (policyLoaded) fetchPolicies();
            if (activeTab === 'activity') fetchActivity();
          }}
          className="gap-1.5 text-xs h-8 text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </Button>
      </div>

      {/* Responsive Header Card */}
      <Card className="bg-card border-border shadow-sm overflow-hidden">
        <div className="h-2 bg-gradient-to-r from-primary via-primary/70 to-emerald-500/60" />
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-border bg-secondary overflow-hidden flex items-center justify-center shrink-0">
                {student.profilePhoto ? (
                  <img
                    src={getAvatarUrl(student.profilePhoto, 160)}
                    alt={student.name}
                    width={80}
                    height={80}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xl sm:text-2xl font-bold text-primary">
                    {(student.name || 'S').charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-2xl font-bold text-foreground truncate">
                    {student.name}
                  </h1>
                  <Badge variant="outline" className={cn('text-[11px] font-semibold', residencyBadge.className)}>
                    {residencyBadge.label}
                  </Badge>
                  <Badge variant="outline" className={cn('text-[11px] font-semibold', profileBadge.className)}>
                    {profileBadge.label}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-mono">@{student.username}</span>
                  {student.studentCode && (
                    <span className="font-mono px-2 py-0.5 rounded bg-secondary text-foreground">
                      {student.studentCode}
                    </span>
                  )}
                  {student.hostel && (
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-primary" />
                      {hostelInfo?.name ? `${hostelInfo.name} (${student.hostel})` : student.hostel}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Home className="w-3.5 h-3.5 text-primary" />
                    Room {student.roomNo || 'Unassigned'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pt-0.5">
                  {student.phone && (
                    <a href={`tel:${student.phone}`} className="inline-flex items-center gap-1 hover:text-primary">
                      <Phone className="w-3.5 h-3.5" />
                      {student.phone}
                    </a>
                  )}
                  {student.email && (
                    <a href={`mailto:${student.email}`} className="inline-flex items-center gap-1 hover:text-primary break-all">
                      <Mail className="w-3.5 h-3.5" />
                      {student.email}
                    </a>
                  )}
                </div>
              </div>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={resendingInvite}
                  onClick={handleResendInvite}
                  className="border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 h-9 text-xs gap-1.5"
                >
                  <Mail className={cn('w-3.5 h-3.5', resendingInvite && 'animate-spin')} />
                  {resendingInvite ? 'Sending...' : 'Resend Invite'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={openEdit}
                  className="border-blue-500/30 text-blue-400 hover:bg-blue-500/10 h-9 text-xs gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Profile
                </Button>
                {student.isActive !== false && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleDeactivate}
                    className="border-red-500/30 text-red-400 hover:bg-red-500/10 h-9 text-xs gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Deactivate
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Quick KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-5 pt-4 border-t border-border/60">
            <div className="p-2.5 rounded-xl bg-secondary/30 border border-border/50">
              <p className="text-[11px] text-muted-foreground">Monthly Rent</p>
              <p className="text-sm sm:text-base font-bold text-foreground">{displayINR(student.fees)}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-secondary/30 border border-border/50">
              <p className="text-[11px] text-muted-foreground">Joining Date</p>
              <p className="text-sm sm:text-base font-bold text-foreground font-mono">
                {formatDateDMY(student.startDate)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-secondary/30 border border-border/50">
              <p className="text-[11px] text-muted-foreground">Valid Until</p>
              <p className="text-sm sm:text-base font-bold text-foreground font-mono">
                {formatDateDMY(student.validDate)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-secondary/30 border border-border/50">
              <p className="text-[11px] text-muted-foreground">Policies Accepted</p>
              <p className="text-sm sm:text-base font-bold text-foreground">{policyAcceptedCount}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 8-Section Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as DetailTab)} className="space-y-4">
        <div className="overflow-x-auto pb-1 -mx-1 px-1">
          <TabsList className="h-auto w-max min-w-full sm:min-w-0 justify-start gap-1 p-1 bg-secondary/60 border border-border/60 rounded-xl">
            <TabsTrigger value="personal" className="text-xs gap-1.5 py-2 px-3">
              <User className="w-3.5 h-3.5" /> Personal
            </TabsTrigger>
            <TabsTrigger value="guardian" className="text-xs gap-1.5 py-2 px-3">
              <Shield className="w-3.5 h-3.5" /> Guardian
            </TabsTrigger>
            <TabsTrigger value="academic" className="text-xs gap-1.5 py-2 px-3">
              <GraduationCap className="w-3.5 h-3.5" /> Academic
            </TabsTrigger>
            <TabsTrigger value="hostel" className="text-xs gap-1.5 py-2 px-3">
              <Home className="w-3.5 h-3.5" /> Hostel & Room
            </TabsTrigger>
            <TabsTrigger value="fees" className="text-xs gap-1.5 py-2 px-3">
              <CreditCard className="w-3.5 h-3.5" /> Fees & Payments
            </TabsTrigger>
            <TabsTrigger value="registration" className="text-xs gap-1.5 py-2 px-3">
              <BookOpen className="w-3.5 h-3.5" /> Custom Fields
            </TabsTrigger>
            <TabsTrigger value="documents" className="text-xs gap-1.5 py-2 px-3">
              <FileText className="w-3.5 h-3.5" /> Docs & Policies
            </TabsTrigger>
            <TabsTrigger value="activity" className="text-xs gap-1.5 py-2 px-3">
              <Activity className="w-3.5 h-3.5" /> Activity
            </TabsTrigger>
          </TabsList>
        </div>

        {/* 1. Personal & Account */}
        <TabsContent value="personal" className="space-y-4">
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Personal Details</CardTitle>
              <CardDescription className="text-xs">Core identity and contact details on file.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <FieldRow label="Full Name" value={student.name} />
              <FieldRow label="Username / User ID" value={student.username} mono />
              <FieldRow label="Student Code" value={student.studentCode} mono />
              <FieldRow label="Phone Number" value={student.phone} mono />
              <FieldRow label="Email Address" value={student.email} />
              <FieldRow label="Date of Birth" value={formatDateDMY(student.dob)} mono />
              <FieldRow label="Residency Status" value={residencyBadge.label} />
              <FieldRow label="Checkout Date" value={formatDateDMY(student.checkoutDate)} mono />
              <FieldRow label="Legal Hold" value={student.isLegalHold ? 'Yes (Active Hold)' : 'No'} />
              <div className="sm:col-span-2 lg:col-span-3">
                <FieldRow label="Permanent Address" value={student.address} />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Account & Access Summary</CardTitle>
              <CardDescription className="text-xs">Safe login metadata (sensitive credentials excluded).</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <FieldRow label="Account Status" value={account?.status || (account?.isActive ? 'ACTIVE' : 'INACTIVE')} />
              <FieldRow label="Auth Provider" value={(account?.authProvider || 'local').toUpperCase()} />
              <FieldRow label="Registration Status" value={account?.registrationStatus || 'active'} />
              <FieldRow label="Email Verified" value={account?.isEmailVerified ? 'Yes' : 'No'} />
              <FieldRow label="Password Reset Required" value={account?.mustChangePassword ? 'Yes' : 'No'} />
              <FieldRow label="Welcome Email Status" value={student.welcomeEmailStatus || 'pending'} />
              <FieldRow label="Last Login" value={formatDateTimeSafe(account?.lastLoginAt, 'Never')} />
              <FieldRow label="Last Login Method" value={account?.lastLoginMethod || '—'} />
              <FieldRow label="Profile Created" value={formatDateTimeSafe(student.createdAt)} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. Guardian & Emergency */}
        <TabsContent value="guardian">
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Guardian & Emergency Contact</CardTitle>
              <CardDescription className="text-xs">Primary family contact for leave notifications and emergencies.</CardDescription>
            </CardHeader>
            <CardContent>
              {student.guardian?.name || student.guardian?.phone || student.parentPhone ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FieldRow label="Guardian Name" value={student.guardian?.name} />
                  <FieldRow label="Relationship" value={student.guardian?.relationship || 'Parent'} />
                  <FieldRow
                    label="Primary Phone"
                    value={
                      student.guardian?.phone || student.parentPhone ? (
                        <a
                          href={`tel:${student.guardian?.phone || student.parentPhone}`}
                          className="text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          {student.guardian?.phone || student.parentPhone}
                        </a>
                      ) : null
                    }
                    mono
                  />
                  <FieldRow
                    label="Alternate Phone"
                    value={
                      student.guardian?.alternatePhone ? (
                        <a
                          href={`tel:${student.guardian.alternatePhone}`}
                          className="text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          {student.guardian.alternatePhone}
                        </a>
                      ) : null
                    }
                    mono
                  />
                  <FieldRow label="Guardian Email" value={student.guardian?.email} />
                  <FieldRow
                    label="Emergency Contact"
                    value={student.guardian?.isEmergencyContact !== false ? 'Primary Emergency Contact' : 'Standard Contact'}
                  />
                </div>
              ) : (
                <EmptyState
                  icon={Shield}
                  title="No Guardian Contact Recorded"
                  description="Add guardian name and phone details from Edit Profile so emergency and leave alerts can be delivered."
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. Academic */}
        <TabsContent value="academic">
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Academic Details</CardTitle>
              <CardDescription className="text-xs">Program, category, and current year/semester.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <FieldRow
                label="Course / Program"
                value={student.courseDetails?.displayValue || student.courseDetails?.customCourseName || student.courseDetails?.courseName || student.course}
              />
              <FieldRow label="Category" value={student.courseDetails?.category} />
              <FieldRow label="Year / Semester" value={student.yearSemester} />
              <FieldRow label="Custom Course Entry" value={student.courseDetails?.isOther ? (student.courseDetails.customCourseName || 'Yes') : 'No'} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Hostel & Room */}
        <TabsContent value="hostel" className="space-y-4">
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Current Hostel & Room Assignment</CardTitle>
              <CardDescription className="text-xs">Branch information, room capacity, and active residency dates.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <FieldRow label="Hostel Branch" value={hostelInfo?.name ? `${hostelInfo.name} (${hostelInfo.code})` : student.hostel} />
              <FieldRow label="Room Number" value={student.roomNo || 'Unassigned'} mono />
              <FieldRow label="Floor" value={student.floor} />
              <FieldRow
                label="Room Occupancy"
                value={room ? `${room.occupiedCount} / ${room.capacity} beds (${room.status})` : 'No room record linked'}
              />
              <FieldRow label="Warden Contact" value={hostelInfo?.wardenName ? `${hostelInfo.wardenName}${hostelInfo.wardenPhone ? ` · ${hostelInfo.wardenPhone}` : ''}` : hostelInfo?.wardenPhone} />
              <FieldRow label="Curfew Time" value={hostelInfo?.settings?.curfewTime} mono />
              <FieldRow label="Joining Date" value={formatDateDMY(student.startDate)} mono />
              <FieldRow label="Valid Until" value={formatDateDMY(student.validDate)} mono />
              <FieldRow label="Emergency Desk" value={hostelInfo?.emergencyContact || hostelInfo?.contactPhone} mono />
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Roommates ({roommates.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {roommates.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No Roommates Found"
                  description={student.roomNo ? 'This student is currently the only active resident in this room.' : 'Assign a room to view co-residents.'}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {roommates.map((mate) => (
                    <Link
                      key={mate._id}
                      to={`/admin/students/${mate._id}`}
                      className="flex items-center gap-3 p-3 rounded-xl border border-border bg-secondary/20 hover:bg-secondary/50 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-full bg-primary/15 text-primary font-bold text-sm flex items-center justify-center overflow-hidden shrink-0">
                        {mate.profilePhoto ? (
                          <img src={getAvatarUrl(mate.profilePhoto, 80)} alt={mate.name} className="w-full h-full object-cover" />
                        ) : (
                          mate.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{mate.name}</p>
                        <p className="text-xs text-muted-foreground font-mono truncate">@{mate.username}</p>
                        {mate.phone && <p className="text-[11px] text-muted-foreground">{mate.phone}</p>}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <History className="w-4 h-4 text-primary" />
                Room & Branch Transfer History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {roomHistory.length === 0 ? (
                <EmptyState
                  icon={History}
                  title="No Room Changes Recorded"
                  description="Room and branch transfers made through Edit Profile are automatically logged here."
                />
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="block md:hidden space-y-2.5">
                    {roomHistory.map((h) => (
                      <div key={h._id} className="p-3 rounded-xl border border-border bg-secondary/20 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            {(h.fromHostel || '—')} / {h.fromRoomNo || 'None'} → {(h.toHostel || '—')} / {h.toRoomNo || 'None'}
                          </span>
                        </div>
                        <p className="text-muted-foreground">{h.reason || 'No reason provided'}</p>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                          <span>By: {h.changedByName || 'Admin'}</span>
                          <span className="font-mono">{formatDateTimeSafe(h.changedAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-border">
                          <TableHead>Date</TableHead>
                          <TableHead>From</TableHead>
                          <TableHead>To</TableHead>
                          <TableHead>Reason</TableHead>
                          <TableHead>Changed By</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {roomHistory.map((h) => (
                          <TableRow key={h._id} className="border-border">
                            <TableCell className="font-mono text-xs">{formatDateTimeSafe(h.changedAt)}</TableCell>
                            <TableCell className="text-xs">{h.fromHostel || '—'} / {h.fromRoomNo || 'Unassigned'}</TableCell>
                            <TableCell className="text-xs font-semibold">{h.toHostel || '—'} / {h.toRoomNo || 'Unassigned'}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{h.reason || '—'}</TableCell>
                            <TableCell className="text-xs">{h.changedByName || 'Admin'}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 5. Fees & Payments */}
        <TabsContent value="fees" className="space-y-4">
          {feesLoading ? (
            <InlineSkeletonList rows={4} />
          ) : feesError ? (
            <Card className="bg-destructive/10 border-destructive/30">
              <CardContent className="py-8 text-center space-y-2">
                <p className="text-sm font-semibold text-foreground">{feesError}</p>
                <Button variant="outline" size="sm" onClick={fetchFeesBundle} className="text-xs gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" /> Retry
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Card className="bg-card border-border">
                  <CardContent className="p-4">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Total Billed</p>
                    <p className="text-lg font-bold text-foreground mt-1">{displayINR(feeSummary?.summary.totalHostelFeesBilled)}</p>
                  </CardContent>
                </Card>
                <Card className="bg-card border-border">
                  <CardContent className="p-4">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Fees Paid</p>
                    <p className="text-lg font-bold text-emerald-400 mt-1">{displayINR(feeSummary?.summary.hostelFeesPaid)}</p>
                  </CardContent>
                </Card>
                <Card className="bg-card border-border">
                  <CardContent className="p-4">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Outstanding</p>
                    <p className="text-lg font-bold text-destructive mt-1">{displayINR(feeSummary?.summary.hostelFeesOutstanding)}</p>
                  </CardContent>
                </Card>
                <Card className="bg-card border-border">
                  <CardContent className="p-4">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Security Deposit</p>
                    <p className="text-lg font-bold text-foreground mt-1">
                      {displayINR(feeSummary?.summary.securityDepositPaid)}{' '}
                      <span className="text-xs font-normal text-muted-foreground">
                        / {displayINR(feeSummary?.summary.securityDepositRequired)}
                      </span>
                    </p>
                  </CardContent>
                </Card>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'ledger', label: `Fee Ledger (${feesList.length})` },
                    { key: 'payments', label: `Payments (${paymentsList.length})` },
                    { key: 'deposits', label: `Deposits (${depositsList.length})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFeeSubTab(item.key)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                      feeSubTab === item.key
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-secondary/40 text-muted-foreground border-border hover:text-foreground'
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <Card className="bg-card border-border">
                <CardContent className="p-4">
                  {feeSubTab === 'ledger' ? (
                    feesList.length === 0 ? (
                      <EmptyState icon={CreditCard} title="No Fee Records" description="No monthly fee invoices have been generated for this student yet." />
                    ) : (
                      <>
                        <div className="block md:hidden space-y-2.5">
                          {feesList.map((f) => (
                            <div key={f._id} className="p-3 rounded-xl border border-border bg-secondary/20 space-y-1.5 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-foreground">{f.month}</span>
                                <Badge variant="outline" className={cn('text-[10px] capitalize', getStatusPillClass(f.status))}>{f.status}</Badge>
                              </div>
                              <div className="grid grid-cols-2 gap-1 text-muted-foreground">
                                <span>Amount: <strong className="text-foreground">{displayINR(f.amount)}</strong></span>
                                <span>Paid: <strong className="text-emerald-400">{displayINR(f.paidAmount)}</strong></span>
                                <span>Due: {formatDateDMY(f.dueDate)}</span>
                                <span>Receipt: {f.receiptNo || '—'}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="hidden md:block overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow className="border-border">
                                <TableHead>Month</TableHead>
                                <TableHead>Amount</TableHead>
                                <TableHead>Late Fee</TableHead>
                                <TableHead>Discount</TableHead>
                                <TableHead>Paid</TableHead>
                                <TableHead>Due Date</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Receipt</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {feesList.map((f) => (
                                <TableRow key={f._id} className="border-border">
                                  <TableCell className="font-semibold text-xs">{f.month}</TableCell>
                                  <TableCell className="text-xs">{displayINR(f.amount)}</TableCell>
                                  <TableCell className="text-xs">{displayINR(f.lateFee)}</TableCell>
                                  <TableCell className="text-xs">{displayINR(f.discount)}</TableCell>
                                  <TableCell className="text-xs text-emerald-400 font-semibold">{displayINR(f.paidAmount)}</TableCell>
                                  <TableCell className="text-xs font-mono">{formatDateDMY(f.dueDate)}</TableCell>
                                  <TableCell>
                                    <Badge variant="outline" className={cn('text-[10px] capitalize', getStatusPillClass(f.status))}>{f.status}</Badge>
                                  </TableCell>
                                  <TableCell className="text-xs font-mono">{f.receiptNo || '—'}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </>
                    )
                  ) : feeSubTab === 'payments' ? (
                    paymentsList.length === 0 ? (
                      <EmptyState icon={CreditCard} title="No Payments Recorded" description="Recorded fee payments and receipts for this student will appear here." />
                    ) : (
                      <>
                        <div className="block md:hidden space-y-2.5">
                          {paymentsList.map((p) => (
                            <div key={p._id} className="p-3 rounded-xl border border-border bg-secondary/20 space-y-1.5 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-semibold text-foreground">{p.receiptNo}</span>
                                <span className="font-bold text-emerald-400">{displayINR(p.amount)}</span>
                              </div>
                              <div className="flex items-center justify-between text-muted-foreground">
                                <span>{p.month} • {p.paymentMode?.toUpperCase()}</span>
                                <span className="font-mono">{formatDateDMY(p.paymentDate)}</span>
                              </div>
                              {p.receiptNo && !isWardenOnly && (
                                <Link
                                  to={`/verify-receipt?no=${encodeURIComponent(p.receiptNo)}`}
                                  className="inline-flex items-center gap-1 text-primary hover:underline text-[11px]"
                                >
                                  <ExternalLink className="w-3 h-3" /> Verify Receipt
                                </Link>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="hidden md:block overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow className="border-border">
                                <TableHead>Receipt #</TableHead>
                                <TableHead>Month</TableHead>
                                <TableHead>Amount</TableHead>
                                <TableHead>Deposit</TableHead>
                                <TableHead>Mode</TableHead>
                                <TableHead>Date</TableHead>
                                <TableHead>Collected By</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {paymentsList.map((p) => (
                                <TableRow key={p._id} className="border-border">
                                  <TableCell className="font-mono text-xs">
                                    {isWardenOnly ? (
                                      <span className="text-foreground">{p.receiptNo}</span>
                                    ) : (
                                      <Link
                                        to={`/verify-receipt?no=${encodeURIComponent(p.receiptNo)}`}
                                        className="text-primary hover:underline"
                                      >
                                        {p.receiptNo}
                                      </Link>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs">{p.month}</TableCell>
                                  <TableCell className="text-xs font-semibold text-emerald-400">{displayINR(p.amount)}</TableCell>
                                  <TableCell className="text-xs">{displayINR(p.securityDeposit)}</TableCell>
                                  <TableCell className="text-xs uppercase">{p.paymentMode}</TableCell>
                                  <TableCell className="text-xs font-mono">{formatDateDMY(p.paymentDate)}</TableCell>
                                  <TableCell className="text-xs">{p.adminName || '—'}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </>
                    )
                  ) : depositsList.length === 0 ? (
                    <EmptyState icon={ShieldCheck} title="No Security Deposits" description="No security deposit ledger entries exist for this student." />
                  ) : (
                    <>
                      <div className="block md:hidden space-y-2.5">
                        {depositsList.map((d) => (
                          <div key={d._id} className="p-3 rounded-xl border border-border bg-secondary/20 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-foreground">{d.receiptNo || 'Deposit Record'}</span>
                              <Badge variant="outline" className={cn('text-[10px] capitalize', getStatusPillClass(d.status))}>{d.status}</Badge>
                            </div>
                            <div className="flex items-center justify-between text-muted-foreground">
                              <span>Paid: <strong className="text-foreground">{displayINR(d.paidAmount)}</strong> / {displayINR(d.amount)}</span>
                              <span className="font-mono">{formatDateDMY(d.collectedDate)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="hidden md:block overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow className="border-border">
                              <TableHead>Receipt #</TableHead>
                              <TableHead>Required</TableHead>
                              <TableHead>Paid</TableHead>
                              <TableHead>Mode</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Collected</TableHead>
                              <TableHead>Refunded</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {depositsList.map((d) => (
                              <TableRow key={d._id} className="border-border">
                                <TableCell className="font-mono text-xs">{d.receiptNo || '—'}</TableCell>
                                <TableCell className="text-xs">{displayINR(d.amount)}</TableCell>
                                <TableCell className="text-xs font-semibold">{displayINR(d.paidAmount)}</TableCell>
                                <TableCell className="text-xs uppercase">{d.paymentMode || '—'}</TableCell>
                                <TableCell>
                                  <Badge variant="outline" className={cn('text-[10px] capitalize', getStatusPillClass(d.status))}>{d.status}</Badge>
                                </TableCell>
                                <TableCell className="text-xs font-mono">{formatDateDMY(d.collectedDate)}</TableCell>
                                <TableCell className="text-xs font-mono">{formatDateDMY(d.refundDate)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        {/* 6. Registration & Custom Fields (Stage 1 + Stage 2) */}
        <TabsContent value="registration" className="space-y-4">
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Stage 1: Admission Form Responses</CardTitle>
                  <CardDescription className="text-xs">
                    Submitted during student registration{student.registrationFormVersion ? ` (Form v${student.registrationFormVersion})` : ''}.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {stage1Snaps.length > 0 ||
              stage1Files.length > 0 ||
              (student.customFields && Object.keys(student.customFields).length > 0) ? (
                <StudentCustomResponsesViewer
                  studentId={student._id}
                  registrationFormVersion={student.registrationFormVersion}
                  title="Registration Responses"
                  customFields={student.customFields}
                  snapshots={stage1Snaps}
                  files={stage1Files}
                />
              ) : (
                <EmptyState
                  icon={BookOpen}
                  title="No Stage 1 Custom Responses"
                  description="No custom registration fields were submitted at admission."
                />
              )}
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Stage 2: Student Profile Completion</CardTitle>
                  <CardDescription className="text-xs">
                    {student.profileCompletionSubmittedAt
                      ? `Submitted on ${formatDateTimeSafe(student.profileCompletionSubmittedAt)}`
                      : student.profileCompletionUpdatedAt
                        ? `Updated on ${formatDateTimeSafe(student.profileCompletionUpdatedAt)}`
                        : 'Collected through the student self-service portal.'}
                  </CardDescription>
                </div>
                <Badge variant="outline" className={cn('text-[11px]', profileBadge.className)}>
                  {profileBadge.label}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              {stage2Snaps.length > 0 ||
              stage2Files.length > 0 ||
              (student.profileCustomFields && Object.keys(student.profileCustomFields).length > 0) ? (
                <StudentCustomResponsesViewer
                  studentId={student._id}
                  registrationFormVersion={student.registrationFormVersion}
                  title="Profile Completion Responses"
                  profileCustomFields={student.profileCustomFields}
                  snapshots={stage2Snaps}
                  files={stage2Files}
                />
              ) : (
                <EmptyState
                  icon={Clock}
                  title="No Stage 2 Profile Responses"
                  description="The student has not submitted additional profile completion fields yet."
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 7. Documents & Policy Acceptances */}
        <TabsContent value="documents" className="space-y-4">
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Uploaded Documents</CardTitle>
              <CardDescription className="text-xs">Files open via short-lived authenticated signed URLs.</CardDescription>
            </CardHeader>
            <CardContent>
              {allFiles.length > 0 ? (
                <StudentCustomResponsesViewer
                  studentId={student._id}
                  registrationFormVersion={student.registrationFormVersion}
                  title="Student Attachments"
                  snapshots={[]}
                  files={allFiles}
                />
              ) : (
                <EmptyState
                  icon={FileText}
                  title="No Uploaded Documents"
                  description="Documents uploaded during registration or profile completion will appear here."
                />
              )}
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-primary" />
                Policy Acceptances
              </CardTitle>
              <CardDescription className="text-xs">Immutable record of policies acknowledged by this student.</CardDescription>
            </CardHeader>
            <CardContent>
              {policyLoading ? (
                <InlineSkeletonList rows={3} />
              ) : policyError ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-xs text-destructive">{policyError}</p>
                  <Button variant="outline" size="sm" onClick={fetchPolicies} className="text-xs">Retry</Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {(policyData?.publishedPolicies || []).length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(policyData?.publishedPolicies || []).map((pol) => {
                        const verId = String(pol.currentPublishedVersionId?._id || '');
                        const isAccepted = Boolean(verId && acceptedVersionIds.has(verId));
                        return (
                          <div key={pol._id} className="p-3 rounded-xl border border-border bg-secondary/20 flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-foreground truncate">{pol.title}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {pol.currentPublishedVersionId?.versionLabel || `v${pol.currentPublishedVersionId?.versionNumber || 1}`}
                                {pol.isMandatory ? ' • Mandatory' : ''}
                              </p>
                            </div>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] shrink-0 gap-1',
                                isAccepted
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                              )}
                            >
                              {isAccepted ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                              {isAccepted ? 'Accepted' : 'Pending'}
                            </Badge>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(policyData?.acceptances || []).length === 0 ? (
                    <EmptyState
                      icon={ShieldCheck}
                      title="No Policy Acceptances Recorded"
                      description="Once this student explicitly accepts published hostel policies, the immutable audit history appears here."
                    />
                  ) : (
                    <>
                      <div className="block md:hidden space-y-2.5">
                        {(policyData?.acceptances || []).map((a) => (
                          <div key={a._id} className="p-3 rounded-xl border border-border bg-secondary/20 space-y-1 text-xs">
                            <p className="font-semibold text-foreground">{a.documentId?.title || a.category}</p>
                            <p className="text-muted-foreground">
                              Version {a.versionLabel || `v${a.versionNumber}`} • {a.acceptedVia || 'PORTAL'}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {formatDateTimeSafe(a.acceptedAt)} • Hash: {(a.acceptedContentHash || '').slice(0, 12)}…
                            </p>
                          </div>
                        ))}
                      </div>
                      <div className="hidden md:block overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow className="border-border">
                              <TableHead>Policy Document</TableHead>
                              <TableHead>Version</TableHead>
                              <TableHead>Accepted At</TableHead>
                              <TableHead>Channel</TableHead>
                              <TableHead>Content Hash</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {(policyData?.acceptances || []).map((a) => (
                              <TableRow key={a._id} className="border-border">
                                <TableCell className="text-xs font-semibold">{a.documentId?.title || a.category}</TableCell>
                                <TableCell className="text-xs font-mono">{a.versionLabel || `v${a.versionNumber}`}</TableCell>
                                <TableCell className="text-xs font-mono">{formatDateTimeSafe(a.acceptedAt)}</TableCell>
                                <TableCell className="text-xs">{a.acceptedVia || 'PORTAL'}</TableCell>
                                <TableCell className="text-xs font-mono text-muted-foreground">{(a.acceptedContentHash || '').slice(0, 14)}…</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 8. Hostel Activity (Paginated) */}
        <TabsContent value="activity" className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {ACTIVITY_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => {
                  setActivityType(t.value);
                  setActivityPage(1);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                  activityType === t.value
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-secondary/40 text-muted-foreground border-border hover:text-foreground'
                )}
              >
                {t.label}
              </button>
            ))}
            <span className="ml-auto text-xs text-muted-foreground">{activityTotal} record{activityTotal === 1 ? '' : 's'}</span>
          </div>

          <Card className="bg-card border-border">
            <CardContent className="p-4">
              {activityLoading ? (
                <InlineSkeletonList rows={4} />
              ) : activityError ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-xs text-destructive">{activityError}</p>
                  <Button variant="outline" size="sm" onClick={fetchActivity} className="text-xs">Retry</Button>
                </div>
              ) : activityItems.length === 0 ? (
                <EmptyState
                  icon={Activity}
                  title={`No ${ACTIVITY_TYPES.find((t) => t.value === activityType)?.label || 'Activity'} Records`}
                  description="There are no recorded events in this category for the student yet."
                />
              ) : (
                <>
                  {/* Mobile stacked cards */}
                  <div className="block md:hidden space-y-2.5">
                    {activityItems.map((item) => (
                      <div key={item._id} className="p-3 rounded-xl border border-border bg-secondary/20 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            {activityType === 'leave'
                              ? `${formatDateDMY(item.leavingDate)} → ${formatDateDMY(item.returnDate)}`
                              : activityType === 'attendance'
                                ? formatDateDMY(item.date)
                                : activityType === 'laundry'
                                  ? `${item.date || '—'} · ${item.timeSlot || '—'} (M${item.machineNumber ?? 1})`
                                  : activityType === 'audit'
                                    ? item.action || 'Audit Event'
                                    : item.title || 'Record'}
                          </span>
                          {(item.status || item.result) && (
                            <Badge variant="outline" className={cn('text-[10px] capitalize shrink-0', getStatusPillClass(item.status || item.result))}>
                              {item.status || item.result}
                            </Badge>
                          )}
                        </div>
                        {(item.description || item.reason || item.notes) && (
                          <p className="text-muted-foreground break-words">
                            {item.description || item.reason || item.notes}
                          </p>
                        )}
                        {(item.adminReply || item.adminMessage) && (
                          <p className="text-primary text-[11px]">Reply: {item.adminReply || item.adminMessage}</p>
                        )}
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                          <span>{activityType === 'audit' ? (item.actorName || 'System') : ''}</span>
                          <span className="font-mono inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {formatDateTimeSafe(item.timestamp || item.createdAt || item.date)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-border">
                          <TableHead>{activityType === 'audit' ? 'Action' : activityType === 'attendance' ? 'Date' : 'Summary'}</TableHead>
                          <TableHead>Details</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>{activityType === 'audit' ? 'Actor' : 'Admin Reply / Note'}</TableHead>
                          <TableHead>Timestamp</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activityItems.map((item) => (
                          <TableRow key={item._id} className="border-border">
                            <TableCell className="text-xs font-semibold">
                              {activityType === 'leave'
                                ? `${formatDateDMY(item.leavingDate)} → ${formatDateDMY(item.returnDate)}`
                                : activityType === 'attendance'
                                  ? formatDateDMY(item.date)
                                  : activityType === 'laundry'
                                    ? `${item.date || '—'} · ${item.timeSlot || '—'} (M${item.machineNumber ?? 1})`
                                    : activityType === 'audit'
                                      ? item.action || '—'
                                      : item.title || '—'}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-xs break-words">
                              {item.description || item.reason || item.notes || '—'}
                            </TableCell>
                            <TableCell>
                              {item.status || item.result ? (
                                <Badge variant="outline" className={cn('text-[10px] capitalize', getStatusPillClass(item.status || item.result))}>
                                  {item.status || item.result}
                                </Badge>
                              ) : '—'}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {activityType === 'audit'
                                ? `${item.actorName || 'System'}${item.actorRole ? ` (${item.actorRole})` : ''}`
                                : item.adminReply || item.adminMessage || '—'}
                            </TableCell>
                            <TableCell className="text-xs font-mono">
                              {formatDateTimeSafe(item.timestamp || item.createdAt || item.date)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {activityTotalPages > 1 && (
                    <div className="mt-4 flex justify-center">
                      <Pagination>
                        <PaginationContent>
                          <PaginationItem>
                            <PaginationPrevious
                              onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                              className={activityPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                            />
                          </PaginationItem>
                          <PaginationItem>
                            <span className="text-xs px-4">
                              Page {activityPage} of {activityTotalPages}
                            </span>
                          </PaginationItem>
                          <PaginationItem>
                            <PaginationNext
                              onClick={() => setActivityPage((p) => Math.min(activityTotalPages, p + 1))}
                              className={activityPage === activityTotalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                            />
                          </PaginationItem>
                        </PaginationContent>
                      </Pagination>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {isAdmin && (
        <EditStudentDialog
          open={isEditOpen}
          onOpenChange={setIsEditOpen}
          editForm={editForm}
          setEditForm={setEditForm}
          editStartDate={editForm.startDate}
          setEditStartDate={(date) => setEditForm((prev) => ({ ...prev, startDate: date }))}
          editEndDate={editForm.endDate}
          setEditEndDate={(date) => setEditForm((prev) => ({ ...prev, endDate: date }))}
          onSubmit={handleEditSubmit}
          submitting={isSaving}
          studentId={student._id}
          hostel={student.hostel || undefined}
          currentRoomNo={student.roomNo || ''}
          registrationFormVersion={student.registrationFormVersion}
          profileCompletionStatus={student.profileCompletionStatus}
          profileCompletionPercentage={student.profileCompletionPercentage}
          profileCompletionSubmittedAt={student.profileCompletionSubmittedAt}
          profileCompletionUpdatedAt={student.profileCompletionUpdatedAt}
          customFields={student.customFields}
          profileCustomFields={student.profileCustomFields}
          customFieldSnapshots={student.customFieldSnapshots}
          customFieldFiles={student.customFieldFiles}
        />
      )}
    </div>
  );
}
