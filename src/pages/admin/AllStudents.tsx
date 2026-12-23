import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { EditStudentDialog } from './components/EditStudentDialog';
import { CompleteRegistrationDialog } from './components/CompleteRegistrationDialog';
import { getAvatarUrl } from '@/utils/imageUtils';
import { formatDateDMY } from '@/utils/dateUtils';
import { useCallback, useEffect, useMemo, useRef, useState, startTransition } from 'react';
import { cn } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import type { StudentApiRecord } from '@/types';
import { getErrorMessage } from '@/utils/errorHandling';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from 'react-toastify';
import { motion } from 'framer-motion';
import {
  Users,
  Search,
  Trash2,
  Pencil,
  CalendarIcon,
  UserCheck,
  UserPlus,
  UserX,
  CheckCircle2,
  Clock,
  Building,
  ShieldCheck,
  Phone,
  Mail,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { format, differenceInDays, parseISO } from 'date-fns';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

interface Student {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  room_no: string;
  fees: number;
  start_date: string;
  valid_date: string;
  username: string;
  email?: string;
  created_at: string;
  registrationFormVersion?: number | null;
  profileCompletionStatus?: 'NOT_REQUIRED' | 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'NEEDS_UPDATE';
  profileCompletionPercentage?: number;
  profileCompletionSubmittedAt?: string | null;
  profileCompletionUpdatedAt?: string | null;
  customFieldSnapshots?: Array<{
    fieldId: string;
    label: string;
    type: string;
    sectionTitle?: string;
    collectionStage?: 'REGISTRATION' | 'PROFILE_COMPLETION';
    value: unknown;
    confidential?: boolean;
  }>;
  customFieldFiles?: Array<{
    fieldId: string;
    fileId: string;
    url: string;
    name: string;
    mimeType?: string;
    size?: number;
    collectionStage?: 'REGISTRATION' | 'PROFILE_COMPLETION';
  }>;
}

function getProfileBadgeInfo(status?: Student['profileCompletionStatus'], pct?: number) {
  switch (status) {
    case 'SUBMITTED':
      return { label: 'Completed', className: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' };
    case 'IN_PROGRESS':
      return { label: `In Progress (${pct ?? 0}%)`, className: 'bg-amber-500/15 text-amber-400 border border-amber-500/30' };
    case 'PENDING':
      return { label: 'Pending', className: 'bg-primary/15 text-primary border border-primary/30' };
    case 'NEEDS_UPDATE':
      return { label: 'Needs Update', className: 'bg-rose-500/15 text-rose-400 border border-rose-500/30' };
    default:
      return { label: 'Not Required', className: 'bg-secondary text-muted-foreground border border-border' };
  }
}

interface PendingApplicant {
  id: string;
  name: string;
  email: string;
  phone: string;
  hostel: string;
  picture?: string;
  submittedAt: string;
  registrationStatus: string;
}

// Helper function to get status based on valid_date
function getStudentStatus(validDate: string | null): { label: string; type: 'expired' | 'warning' | 'active' } {
  if (!validDate) return { label: 'N/A', type: 'active' };

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const valid = parseISO(validDate);
  const daysLeft = differenceInDays(valid, today);

  if (daysLeft < 0) {
    return { label: 'Expired', type: 'expired' };
  } else if (daysLeft <= 5) {
    return { label: `${daysLeft} days left`, type: 'warning' };
  }
  return { label: 'Active', type: 'active' };
}

export default function AllStudents() {
  const { user, isAdmin, isWarden, loading } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const { selectedHostel, branches } = useHostel();
  const navigate = useNavigate();
  const [students, setStudents] = useState<Student[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [profileFilter, setProfileFilter] = useState<'ALL' | 'COMPLETED' | 'PENDING' | 'IN_PROGRESS' | 'NEEDS_UPDATE'>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    room_no: '',
    fees: '',
    username: '',
    startDate: undefined as Date | undefined,
    endDate: undefined as Date | undefined,
  });

  // Approval Workflow State
  const [activeTab, setActiveTab] = useState<'active' | 'pending'>('active');
  const [pendingRegistrations, setPendingRegistrations] = useState<PendingApplicant[]>([]);
  const [pendingBranchFilter, setPendingBranchFilter] = useState<string>('All');
  const pendingBranchOptions = useMemo(() => {
    const codes = Array.from(
      new Set(
        (branches || [])
          .map((b) => b.code || b.name)
          .filter((code): code is string => Boolean(code && code.trim()))
      )
    );
    return ['All', ...codes];
  }, [branches]);
  const [isPendingLoading, setIsPendingLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [registeringApplicant, setRegisteringApplicant] = useState<PendingApplicant | null>(null);

  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && (!user || !hasStaffAccess)) {
      navigate('/login?role=admin');
    }
  }, [user, hasStaffAccess, loading, navigate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      // startTransition: table re-render from search is non-urgent
      startTransition(() => {
        setDebouncedSearch(searchQuery);
        setCurrentPage(1);
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchStudents = useCallback(async (signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      setFetchError(null);
      const response = await api.get('/students', {
        params: {
          hostel: selectedHostel,
          search: debouncedSearch,
          profileStatus: profileFilter === 'ALL' ? undefined : profileFilter,
          page: currentPage,
          limit: 20,
        },
        signal,
      });
      if (response.data?.success) {
        const rawList: StudentApiRecord[] = Array.isArray(response.data.data) ? response.data.data : [];
        const mapped = rawList
          .filter((s) => s && !deletedIdsRef.current.has(s._id))
          .map((s) => ({
            id: s._id,
            user_id: typeof s.userId === 'string' ? s.userId : s.userId?._id || '',
            name: s.name || '',
            phone: s.phone || '',
            room_no: s.roomNo || '',
            fees: typeof s.fees === 'number' ? s.fees : 0,
            start_date: s.startDate || '',
            valid_date: s.validDate || '',
            username: s.username || '',
            email: s.email || (typeof s.userId === 'object' && s.userId !== null ? s.userId.email : '') || '',
            created_at: s.createdAt || '',
            registrationFormVersion: s.registrationFormVersion ?? null,
            profileCompletionStatus: s.profileCompletionStatus || 'NOT_REQUIRED',
            profileCompletionPercentage: s.profileCompletionPercentage ?? 100,
            profileCompletionSubmittedAt: s.profileCompletionSubmittedAt || null,
            profileCompletionUpdatedAt: s.profileCompletionUpdatedAt || null,
            customFieldSnapshots: s.customFieldSnapshots || [],
            customFieldFiles: s.customFieldFiles || [],
          }));
        setStudents(mapped);
        setTotalPages(response.data.totalPages || 1);
        setFetchError(null);
      } else {
        setFetchError(response.data?.message || 'Failed to fetch students');
      }
    } catch (error: unknown) {
      const errObj = typeof error === 'object' && error !== null ? (error as { name?: string; code?: string }) : {}; if (errObj.name === 'CanceledError' || errObj.code === 'ERR_CANCELED') {
        return;
      }
      console.error('Error fetching students:', error);
      const errorMsg = getErrorMessage(error, 'Failed to fetch students');
      setFetchError(errorMsg);
      toast.error(errorMsg);
    } finally {
      setIsLoading(false);
    }
  }, [selectedHostel, debouncedSearch, profileFilter, currentPage]);

  const fetchPendingRegistrations = useCallback(async (filterOverride?: string) => {
    try {
      setIsPendingLoading(true);
      const branchParam = filterOverride !== undefined ? filterOverride : pendingBranchFilter;
      const res = await api.get('/students/pending-registrations', {
        params: {
          hostel: branchParam === 'All' ? undefined : branchParam,
        },
      });
      if (res.data?.success) {
        setPendingRegistrations(res.data.data || []);
      }
    } catch (error) {
      console.error('Error fetching pending registrations:', error);
    } finally {
      setIsPendingLoading(false);
    }
  }, [pendingBranchFilter]);

  useEffect(() => {
    if (user && hasStaffAccess) {
      const controller = new AbortController();
      fetchStudents(controller.signal);
      return () => {
        controller.abort();
      };
    }
  }, [user, hasStaffAccess, fetchStudents]);

  useEffect(() => {
    if (user && hasStaffAccess) {
      fetchPendingRegistrations();
    }
  }, [user, hasStaffAccess, fetchPendingRegistrations]);

  const handleApproveRegistration = async (applicantId: string, applicantName: string) => {
    try {
      setActionLoadingId(applicantId);
      const res = await api.post(`/students/approve-registration/${applicantId}`);
      if (res.data?.success) {
        toast.success(`Registration approved for ${applicantName}! The resident can now sign in with Google to set their credentials.`);
        setPendingRegistrations((prev) => prev.filter((item) => item.id !== applicantId));
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to approve registration'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRejectRegistration = async (applicantId: string, applicantName: string) => {
    const reason = window.prompt(`Enter reason for declining ${applicantName}'s registration (optional):`, 'Does not meet current room vacancy requirements');
    if (reason === null) return;

    try {
      setActionLoadingId(applicantId);
      const res = await api.post(`/students/reject-registration/${applicantId}`, { reason });
      if (res.data?.success) {
        toast.info(`Declined registration for ${applicantName}.`);
        setPendingRegistrations((prev) => prev.filter((item) => item.id !== applicantId));
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to decline registration'));
    } finally {
      setActionLoadingId(null);
    }
  };

  const [resendingId, setResendingId] = useState<string | null>(null);

  const handleResendInvite = async (studentId: string, studentEmail: string) => {
    setResendingId(studentId);
    try {
      const res = await api.post(`/students/${studentId}/resend-invite`);
      if (res.data?.success) {
        toast.success(`Activation invite queued successfully for ${studentEmail}`);
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to resend invite'));
    } finally {
      setResendingId(null);
    }
  };

  const openEditDialog = (student: Student) => {
    setEditingStudent(student);
    setEditForm({
      name: student.name || '',
      room_no: student.room_no || '',
      fees: student.fees?.toString() || '',
      username: student.username || '',
      startDate: student.start_date ? new Date(student.start_date) : undefined,
      endDate: student.valid_date ? new Date(student.valid_date) : undefined,
    });
    setIsDialogOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    setIsSubmitting(true);

    try {
      await api.put(`/students/${editingStudent.id}`, {
        name: editForm.name,
        roomNo: editForm.room_no,
        fees: parseFloat(editForm.fees) || null,
        username: editForm.username.toLowerCase(),
        startDate: editForm.startDate ? format(editForm.startDate, 'yyyy-MM-dd') : null,
        validDate: editForm.endDate ? format(editForm.endDate, 'yyyy-MM-dd') : null,
      });

      toast.success('Student updated successfully');
      setIsDialogOpen(false);
      setEditingStudent(null);
      fetchStudents();
    } catch (error: unknown) {
      console.error('Error updating student:', error);
      toast.error(getErrorMessage(error, 'Failed to update student'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const deleteStudent = async (studentId: string) => {
    if (!confirm('Are you sure you want to delete this student?')) return;

    try {
      // Track this ID so it never comes back from any future fetch
      deletedIdsRef.current.add(studentId);
      // Immediately remove from UI
      setStudents((prev) => prev.filter((s) => s.id !== studentId));
      await api.delete(`/students/${studentId}`);
      toast.success('Student deleted successfully');
    } catch (error) {
      console.error('Error deleting student:', error);
      toast.error('Failed to delete student');
      // Undo: allow it back and refetch real state
      deletedIdsRef.current.delete(studentId);
      fetchStudents();
    }
  };

  const filteredStudents = students; // Filtering is now done on the server

  if (loading || isLoading) {
    return (
      <div className="py-8"><InlineSkeletonList rows={5} /></div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-primary-foreground" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-foreground">
              All Students - {selectedHostel}
            </h2>
            <p className="text-muted-foreground text-sm">{filteredStudents.length} students</p>
          </div>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, phone, or room..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-secondary border-border w-full"
          />
        </div>
      </div>

      {/* Tabs Switcher: Active Students vs Pending Registrations */}
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('active')}
          className={cn(
            "px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2",
            activeTab === 'active'
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
          )}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Active Residents ({students.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={cn(
            "px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-2 relative",
            activeTab === 'pending'
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
          )}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Pending Approvals</span>
          {pendingRegistrations.length > 0 && (
            <span className={cn(
              "px-1.5 py-0.2 rounded-full text-[10px] font-extrabold",
              activeTab === 'pending' ? "bg-white/20 text-white" : "bg-primary/20 text-primary"
            )}>
              {pendingRegistrations.length}
            </span>
          )}
        </button>

        {activeTab === 'pending' && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => fetchPendingRegistrations()}
            disabled={isPendingLoading}
            className="ml-auto text-xs text-muted-foreground hover:text-foreground h-8 gap-1.5"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", isPendingLoading && "animate-spin")} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        )}
      </div>

      {activeTab === 'pending' ? (
        /* PENDING REGISTRATIONS VIEW */
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4"
        >
          {/* Branch Quick Filter for Pending Approvals */}
          <div className="flex items-center justify-between gap-2 flex-wrap pb-1">
            <div className="flex items-center gap-1.5 bg-secondary/50 p-1 rounded-xl border border-border/60">
              {pendingBranchOptions.map((branch) => (
                <button
                  key={branch}
                  type="button"
                  onClick={() => setPendingBranchFilter(branch)}
                  className={cn(
                    "px-3 py-1 text-xs font-semibold rounded-lg transition-all",
                    pendingBranchFilter === branch
                      ? "bg-card text-foreground shadow-sm font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {branch === 'All' ? 'All Branches' : branch}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Showing {pendingRegistrations.length} pending applicant{pendingRegistrations.length === 1 ? '' : 's'}
            </p>
          </div>

          {isPendingLoading ? (
            <div className="py-8"><InlineSkeletonList rows={3} /></div>
          ) : pendingRegistrations.length === 0 ? (
            <Card className="bg-card border-border">
              <CardContent className="py-12 text-center space-y-2">
                <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-2" />
                <h3 className="font-bold text-foreground text-sm">No Pending Registrations</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  All new resident applications have been approved or processed. When someone signs up via Google, their application will appear here for verification.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card className="bg-card border-border overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border hover:bg-transparent">
                      <TableHead className="text-muted-foreground text-xs">Applicant</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Google Email</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Phone</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Hostel Branch</TableHead>
                      <TableHead className="text-muted-foreground text-xs">Submitted At</TableHead>
                      <TableHead className="text-muted-foreground text-xs text-right">Review Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingRegistrations.map((applicant) => (
                      <TableRow key={applicant.id} className="border-border hover:bg-secondary/40 content-visibility-auto">
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2.5">
                            {applicant.picture ? (
                              <img
                                src={getAvatarUrl(applicant.picture, 64)}
                                alt={applicant.name}
                                width={32}
                                height={32}
                                loading="lazy"
                                decoding="async"
                                className="w-8 h-8 rounded-full border border-border object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                                {applicant.name.charAt(0)}
                              </div>
                            )}
                            <div>
                              <div className="font-semibold text-foreground text-xs">{applicant.name}</div>
                              <span className="text-[10px] text-emerald-500 font-medium flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Google Verified
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {applicant.email}
                        </TableCell>
                        <TableCell className="text-xs text-foreground font-mono">
                          {applicant.phone || 'N/A'}
                        </TableCell>
                        <TableCell className="text-xs">
                          <Badge variant="outline" className="text-primary border-primary/30 font-semibold">
                            {applicant.hostel}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {applicant.submittedAt ? format(new Date(applicant.submittedAt), 'PP p') : '-'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              size="sm"
                              onClick={() => setRegisteringApplicant(applicant)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-8 px-3 text-xs rounded-lg gap-1.5 shadow-sm"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Register & Approve</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={actionLoadingId === applicant.id}
                              onClick={() => handleRejectRegistration(applicant.id, applicant.name)}
                              className="border-destructive/40 text-destructive hover:bg-destructive/10 h-8 px-2.5 text-xs rounded-lg gap-1"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>Decline</span>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}
        </motion.div>
      ) : (
        /* ACTIVE STUDENTS VIEW */
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            {(
              [
                { value: 'ALL', label: 'All Students' },
                { value: 'COMPLETED', label: 'Profile Completed' },
                { value: 'PENDING', label: 'Profile Pending' },
                { value: 'IN_PROGRESS', label: 'Profile In Progress' },
                { value: 'NEEDS_UPDATE', label: 'Needs Update' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setProfileFilter(opt.value);
                  setCurrentPage(1);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                  profileFilter === opt.value
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-secondary/40 text-muted-foreground border-border hover:text-foreground'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {fetchError ? (
            <Card className="bg-destructive/10 border-destructive/20 mb-4">
              <CardContent className="py-8 text-center space-y-3">
                <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
                <h3 className="font-bold text-foreground text-sm">Failed to Load Students</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">{fetchError}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fetchStudents()}
                  className="border-destructive/30 hover:bg-destructive/10 text-destructive gap-2 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Loading
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="block md:hidden space-y-3">
                {filteredStudents.length === 0 ? (
                  <Card className="bg-card border-border">
                    <CardContent className="py-12 text-center">
                      <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                      <p className="text-muted-foreground">
                        {searchQuery ? 'No students match your search' : `No students found in ${selectedHostel}`}
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  filteredStudents.map((student) => {
                    const status = getStudentStatus(student.valid_date);
                    return (
                      <Card key={student.id} className="bg-card border-border content-visibility-card">
                        <CardContent className="p-4 space-y-3">
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="font-semibold text-foreground text-base">{student.name}</p>
                              <p className="text-xs text-muted-foreground font-mono">@{student.username || '-'}</p>
                            </div>
                            <Badge variant="outline" className="text-primary border-primary/30 font-bold">
                              {student.room_no || 'N/A'}
                            </Badge>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-sm">
                            <div>
                              <p className="text-muted-foreground text-xs">Phone</p>
                              <p className="text-foreground">{student.phone || '-'}</p>
                            </div>
                            <div>
                              <p className="text-muted-foreground text-xs">Fees</p>
                              <p className="text-foreground font-semibold">{student.fees ? `₹${student.fees.toLocaleString('en-IN')}` : '-'}</p>
                            </div>
                            <div>
                              <p className="text-muted-foreground text-xs">Start Date</p>
                              <p className="text-foreground text-xs font-mono">{formatDateDMY(student.start_date)}</p>
                            </div>
                            <div>
                              <p className="text-muted-foreground text-xs">End Date</p>
                              <p className="text-foreground text-xs font-mono">{formatDateDMY(student.valid_date)}</p>
                            </div>
                            <div>
                              <p className="text-muted-foreground text-xs mb-1">Status</p>
                              <span className={cn(
                                "px-2.5 py-0.5 rounded-full text-xs font-semibold inline-block",
                                status.type === 'expired' && "bg-destructive/15 text-destructive border border-destructive/30",
                                status.type === 'warning' && "bg-orange-500/15 text-orange-500 border border-orange-500/30",
                                status.type === 'active' && "bg-primary/15 text-primary border border-primary/30"
                              )}>{status.label}</span>
                            </div>
                            <div>
                              <p className="text-muted-foreground text-xs mb-1">Profile</p>
                              {(() => {
                                const pInfo = getProfileBadgeInfo(student.profileCompletionStatus, student.profileCompletionPercentage);
                                return (
                                  <span className={cn("px-2.5 py-0.5 rounded-full text-[11px] font-semibold inline-block", pInfo.className)}>
                                    {pInfo.label}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>

                          {/* Mobile Action Buttons Bar */}
                          <div className="flex items-center gap-2 pt-2.5 border-t border-border/50">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={resendingId === student.id}
                              onClick={() => handleResendInvite(student.id, student.email || student.username)}
                              className="flex-1 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 h-8 px-2 text-xs flex items-center justify-center gap-1.5 rounded-lg"
                              title="Send Welcome / Activation Email"
                            >
                              <Mail className={cn("w-3.5 h-3.5", resendingId === student.id && "animate-spin")} />
                              <span>{resendingId === student.id ? 'Sending...' : 'Invite'}</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEditDialog(student)}
                              className="flex-1 border-blue-500/30 text-blue-400 hover:bg-blue-500/10 h-8 px-2 text-xs flex items-center justify-center gap-1.5 rounded-lg"
                              title="Edit Student"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => deleteStudent(student.id)}
                              className="flex-1 border-red-500/30 text-red-400 hover:bg-red-500/10 h-8 px-2 text-xs flex items-center justify-center gap-1.5 rounded-lg"
                              title="Delete Student"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })
                )}
              </div>

              {/* Desktop Table View */}
              <Card className="bg-card border-border overflow-hidden hidden md:block">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-border hover:bg-secondary/50">
                        <TableHead className="text-foreground font-bold">Name</TableHead>
                        <TableHead className="text-foreground font-bold">User ID</TableHead>
                        <TableHead className="text-foreground font-bold hidden lg:table-cell">Phone</TableHead>
                        <TableHead className="text-foreground font-bold">Room</TableHead>
                        <TableHead className="text-foreground font-bold">Fees</TableHead>
                        <TableHead className="text-foreground font-bold hidden lg:table-cell">Start Date</TableHead>
                        <TableHead className="text-foreground font-bold">End Date</TableHead>
                        <TableHead className="text-foreground font-bold">Status</TableHead>
                        <TableHead className="text-foreground font-bold">Profile</TableHead>
                        <TableHead className="text-foreground font-bold">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredStudents.map((student) => {
                        const status = getStudentStatus(student.valid_date);
                        return (
                          <TableRow key={student.id} className="border-border hover:bg-secondary/30 content-visibility-auto">
                            <TableCell className="font-semibold text-foreground">{student.name}</TableCell>
                            <TableCell className="text-foreground font-medium">{student.username || '-'}</TableCell>
                            <TableCell className="text-foreground font-medium hidden lg:table-cell">{student.phone || '-'}</TableCell>
                            <TableCell>
                              <Badge variant="outline" className="text-primary border-primary/30 font-bold">
                                {student.room_no || 'N/A'}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-foreground font-semibold">
                              {student.fees ? `₹${student.fees.toLocaleString('en-IN')}` : '-'}
                            </TableCell>
                            <TableCell className="text-foreground font-medium font-mono hidden lg:table-cell">
                              {formatDateDMY(student.start_date)}
                            </TableCell>
                            <TableCell className="text-foreground font-medium font-mono">
                              {formatDateDMY(student.valid_date)}
                            </TableCell>
                            <TableCell>
                              <span className={cn(
                                "px-2.5 py-1 rounded-full text-xs font-semibold inline-block",
                                status.type === 'expired' && "bg-destructive/15 text-destructive border border-destructive/30",
                                status.type === 'warning' && "bg-orange-500/15 text-orange-500 border border-orange-500/30",
                                status.type === 'active' && "bg-primary/15 text-primary border border-primary/30"
                              )}>
                                {status.label}
                              </span>
                            </TableCell>
                            <TableCell>
                              {(() => {
                                const pInfo = getProfileBadgeInfo(student.profileCompletionStatus, student.profileCompletionPercentage);
                                return (
                                  <span className={cn("px-2.5 py-1 rounded-full text-[11px] font-semibold inline-block whitespace-nowrap", pInfo.className)}>
                                    {pInfo.label}
                                  </span>
                                );
                              })()}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1.5 flex-wrap">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={resendingId === student.id}
                                  onClick={() => handleResendInvite(student.id, student.email || student.username)}
                                  className="border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 h-8 px-2"
                                  title="Resend Welcome / Activation Email"
                                >
                                  <Mail className="w-3.5 h-3.5 mr-1" />
                                  {resendingId === student.id ? 'Sending...' : 'Invite'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openEditDialog(student)}
                                  className="border-blue-500/30 text-blue-400 hover:bg-blue-500/10 h-8 px-2"
                                >
                                  <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => deleteStudent(student.id)}
                                  className="border-red-500/30 text-red-400 hover:bg-red-500/10 h-8 px-2"
                                >
                                  <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {filteredStudents.length === 0 && (
                  <CardContent className="py-12 text-center">
                    <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                    <p className="text-muted-foreground">
                      {searchQuery ? 'No students match your search' : `No students found in ${selectedHostel}`}
                    </p>
                  </CardContent>
                )}
              </Card>

              {totalPages > 1 && (
                <div className="mt-4 flex justify-center">
                  <Pagination>
                    <PaginationContent>
                      <PaginationItem>
                        <PaginationPrevious
                          onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                          className={currentPage === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                        />
                      </PaginationItem>
                      <PaginationItem>
                        <span className="text-sm px-4">Page {currentPage} of {totalPages}</span>
                      </PaginationItem>
                      <PaginationItem>
                        <PaginationNext
                          onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                          className={currentPage === totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                        />
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              )}
            </>
          )}
        </motion.div>
      )}

      <EditStudentDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        editForm={editForm}
        setEditForm={setEditForm}
        editStartDate={editForm.startDate}
        setEditStartDate={(date) => setEditForm(prev => ({ ...prev, startDate: date }))}
        editEndDate={editForm.endDate}
        setEditEndDate={(date) => setEditForm(prev => ({ ...prev, endDate: date }))}
        onSubmit={handleEditSubmit}
        submitting={isSubmitting}
        studentId={editingStudent?.id}
        registrationFormVersion={editingStudent?.registrationFormVersion}
        profileCompletionStatus={editingStudent?.profileCompletionStatus}
        profileCompletionPercentage={editingStudent?.profileCompletionPercentage}
        profileCompletionSubmittedAt={editingStudent?.profileCompletionSubmittedAt}
        profileCompletionUpdatedAt={editingStudent?.profileCompletionUpdatedAt}
        customFieldSnapshots={editingStudent?.customFieldSnapshots}
        customFieldFiles={editingStudent?.customFieldFiles}
      />

      <CompleteRegistrationDialog
        open={!!registeringApplicant}
        onOpenChange={(open) => !open && setRegisteringApplicant(null)}
        applicant={registeringApplicant}
        onSuccess={() => {
          fetchPendingRegistrations();
          fetchStudents();
        }}
      />
    </div>
  );
}