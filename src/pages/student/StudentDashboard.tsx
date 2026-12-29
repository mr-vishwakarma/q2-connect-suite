import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { StatCard } from '@/components/ui/stat-card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { StudentIDCard } from '@/components/admin/StudentIDCard';
import {
  CalendarCheck,
  MessageSquare,
  Lightbulb,
  CheckCircle,
  Download,
  Printer,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  ClipboardCheck,
  ArrowRight,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { toast } from 'react-toastify';
import { MealRatingWidget } from '@/components/student/MealRatingWidget';
import { HostelIssuesCard } from '@/components/student/HostelIssuesCard';
import { CommunityIssuesModal } from '@/components/student/CommunityIssuesModal';
import { dashboardService } from '@/services/api';

interface StudentData {
  name: string;
  username: string;
  email?: string | null;
  phone?: string | null;
  parent_phone?: string | null;
  room_no: string | null;
  fees: number | null;
  start_date: string | null;
  valid_date: string | null;
  hostel: string | null;
  student_code?: string | null;
  profile_photo?: string | null;
}

export default function StudentDashboard() {
  const { user, profile, loading: authLoading } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const idCardRef = useRef<HTMLDivElement>(null);
  const [showMealWidget, setShowMealWidget] = useState(false);
  const [issuesModalOpen, setIssuesModalOpen] = useState(false);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);

  // Support deep link from notifications: /student/dashboard?issues=open&issueId=...
  useEffect(() => {
    if (searchParams.get('issues') === 'open') {
      const targetId = searchParams.get('issueId');
      setSelectedIssueId(targetId || null);
      setIssuesModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('issues');
      next.delete('issueId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleOpenIssuesBoard = useCallback((issueId?: string) => {
    setSelectedIssueId(issueId || null);
    setIssuesModalOpen(true);
  }, []);

  // Defer secondary MealRatingWidget slightly after initial viewport paint
  useEffect(() => {
    const id = typeof window !== 'undefined' ? window.requestAnimationFrame(() => setShowMealWidget(true)) : 0;
    return () => {
      if (id && typeof window !== 'undefined') window.cancelAnimationFrame(id);
    };
  }, []);

  const {
    data: dashboardData,
    isLoading: isDashboardLoading,
    isError: isDashboardError,
    refetch: refetchDashboard,
  } = useQuery({
    queryKey: ['student-dashboard', user?.id, user?.organizationId],
    queryFn: async ({ signal }) => {
      const response = await dashboardService.getStudentDashboard();
      if (!response.success || !response.data) {
        throw new Error('Failed to load student dashboard');
      }
      void signal;
      return response.data;
    },
    enabled: Boolean(user && user.role === 'student'),
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: 1,
  });

  const studentData: StudentData | null = useMemo(() => {
    if (dashboardData?.student) return dashboardData.student;
    if (profile) {
      return {
        name: profile.name,
        username: profile.username || user?.username || '',
        email: profile.email ?? user?.email ?? null,
        room_no: profile.room_no ?? null,
        fees: profile.fees ?? null,
        start_date: null,
        valid_date: null,
        hostel: profile.hostel ?? null,
        profile_photo: profile.profilePhoto ?? null,
      };
    }
    return null;
  }, [dashboardData?.student, profile, user?.email, user?.username]);

  const stats = useMemo(
    () =>
      dashboardData?.stats || {
        leaveRequests: 0,
        complaints: 0,
        suggestions: 0,
        approvedRequests: 0,
      },
    [dashboardData?.stats]
  );

  // Download Student ID Card as high-resolution PNG image (lazy-loads html2canvas only on demand)
  const handleDownloadIDCard = useCallback(async () => {
    const cardElem = document.getElementById('student-id-card-element');
    if (!cardElem) return;
    try {
      toast.info('Generating high-resolution ID card...');
      const html2canvasModule = await import('html2canvas');
      const html2canvas = html2canvasModule.default;
      const canvas = await html2canvas(cardElem, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: null,
      });
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `${(studentData?.name || user?.name || 'Student').replace(/\s+/g, '_')}_ID_Card.png`;
      link.href = dataUrl;
      link.click();
      toast.success('ID Card downloaded successfully!');
    } catch (err) {
      console.error('Download ID card error:', err);
      toast.error('Failed to download image. You can use Print ID Card instead.');
    }
  }, [studentData?.name, user?.name]);

  // Print Student ID Card safely via DOM construction (no document.write HTML interpolation)
  const handlePrintIDCard = useCallback(() => {
    const cardElem = document.getElementById('student-id-card-element');
    if (!cardElem) return;
    const printWindow = window.open('', '_blank', 'width=600,height=800');
    if (!printWindow) {
      toast.error('Please allow popups to print ID card');
      return;
    }

    const printDoc = printWindow.document;
    printDoc.open();
    let htmlEl = printDoc.documentElement;
    if (!htmlEl) {
      htmlEl = printDoc.createElement('html');
      printDoc.appendChild(htmlEl);
    }
    let headEl = printDoc.head;
    if (!headEl) {
      headEl = printDoc.createElement('head');
      htmlEl.appendChild(headEl);
    } else {
      while (headEl.firstChild) headEl.removeChild(headEl.firstChild);
    }
    let bodyEl = printDoc.body;
    if (!bodyEl) {
      bodyEl = printDoc.createElement('body');
      htmlEl.appendChild(bodyEl);
    } else {
      while (bodyEl.firstChild) bodyEl.removeChild(bodyEl.firstChild);
    }

    const titleEl = printDoc.createElement('title');
    titleEl.textContent = `Student ID Card - ${studentData?.name || user?.name || 'Student'}`;
    headEl.appendChild(titleEl);

    document.querySelectorAll('link[rel="stylesheet"], style').forEach((styleNode) => {
      headEl.appendChild(printDoc.importNode(styleNode, true));
    });

    const styleEl = printDoc.createElement('style');
    styleEl.textContent = [
      '@page { size: auto; margin: 15mm; }',
      'body { margin: 0; padding: 20px; display: flex; justify-content: center; align-items: center; background: #fff; font-family: sans-serif; }',
      '@media print {',
      '  body { padding: 0; background: transparent; }',
      '  #student-id-card-element { -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
      '}',
    ].join('\n');
    headEl.appendChild(styleEl);

    bodyEl.appendChild(printDoc.importNode(cardElem, true));
    printDoc.close();

    try {
      printWindow.opener = null;
    } catch {
      // Ignore read-only opener in test doubles
    }

    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 300);
  }, [studentData?.name, user?.name]);

  const statCards = useMemo(() => [
    { title: 'Leave Requests', value: stats.leaveRequests, icon: CalendarCheck, color: 'text-primary', bg: 'bg-primary/10 shadow-sm' },
    { title: 'Approved', value: stats.approvedRequests, icon: CheckCircle, color: 'text-green-500', bg: 'bg-green-500/10 shadow-sm' },
    { title: 'Complaints', value: stats.complaints, icon: MessageSquare, color: 'text-amber-500', bg: 'bg-amber-500/10 shadow-sm' },
    { title: 'Suggestions', value: stats.suggestions, icon: Lightbulb, color: 'text-blue-500', bg: 'bg-blue-500/10 shadow-sm' },
  ], [stats]);

  const isValidDate = useMemo(() => {
    return studentData?.valid_date ? new Date(studentData.valid_date) >= new Date() : true;
  }, [studentData?.valid_date]);

  const hostelLabel = studentData?.hostel ? `${studentData.hostel} Hostel` : 'Hostel Resident';
  const profileCompletion = dashboardData?.profileCompletion;
  const shouldShowProfileBanner = Boolean(
    profileCompletion &&
      profileCompletion.enableProfileCompletion &&
      profileCompletion.showProfileCompletionReminder !== false &&
      (profileCompletion.status === 'PENDING' ||
        profileCompletion.status === 'IN_PROGRESS' ||
        profileCompletion.status === 'NEEDS_UPDATE')
  );
  const showCardSkeleton = authLoading || (isDashboardLoading && !studentData);
  const showStatsSkeleton = isDashboardLoading && !dashboardData;

  return (
    <DashboardLayout title="Dashboard" isAdmin={false}>
      <div className="space-y-4 sm:space-y-6 animate-fade-in">
        {isDashboardError && (
          <div className="bg-card border border-destructive/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-destructive">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">Could not refresh dashboard summary. Please retry.</span>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => refetchDashboard()} className="h-7 px-2.5 text-xs shrink-0 gap-1">
              <RefreshCw className="w-3 h-3" />
              Retry
            </Button>
          </div>
        )}

        {/* Compact Welcome Section — renders immediately using authenticated identity */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-card border border-border rounded-xl sm:rounded-2xl p-3.5 sm:p-5 shadow-card relative overflow-hidden flex items-center justify-between gap-3"
        >
          <div className="absolute top-0 right-0 w-28 h-28 bg-primary/5 rounded-full -translate-y-1/2 translate-x-1/2 pointer-events-none" />
          <div className="min-w-0">
            <h2 className="text-base sm:text-2xl font-bold text-foreground truncate">
              Welcome back, <span className="text-primary">{studentData?.name || user?.name || 'Resident'}</span>!
            </h2>
            <p className="text-muted-foreground text-xs hidden sm:block mt-0.5">
              Your official resident credential and real-time hostel overview.
            </p>
            <p className="text-muted-foreground text-[11px] sm:hidden truncate mt-0.5">
              {studentData?.room_no ? `Room ${studentData.room_no}` : 'Resident'} • {hostelLabel}
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-2">
            <Link
              to="/student/fee-history"
              className="hidden sm:inline-flex items-center px-3 py-1 rounded-lg text-xs font-medium bg-secondary hover:bg-secondary/80 text-foreground transition-colors"
            >
              Fee History
            </Link>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase">
              {isValidDate ? 'Active' : 'Due'}
            </span>
          </div>
        </motion.div>

        {/* Stage 2 Profile Completion Action Banner */}
        {shouldShowProfileBanner && profileCompletion && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-card border border-primary/30 rounded-xl sm:rounded-2xl p-4 sm:p-5 shadow-card space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary shrink-0">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-base font-bold text-foreground">
                      Complete Your Student Profile
                    </h3>
                    <Badge
                      variant="outline"
                      className={
                        profileCompletion.requireProfileCompletion
                          ? 'text-[10px] border-amber-500/40 text-amber-300 bg-amber-500/10'
                          : 'text-[10px] border-primary/40 text-primary bg-primary/10'
                      }
                    >
                      {profileCompletion.status === 'NEEDS_UPDATE'
                        ? 'Update Required'
                        : profileCompletion.requireProfileCompletion
                          ? 'Required by Hostel'
                          : profileCompletion.status === 'IN_PROGRESS'
                            ? 'In Progress'
                            : 'Pending'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Provide your remaining academic, guardian, and resident details requested by your hostel.
                    {profileCompletion.remainingRequiredCount > 0 &&
                      ` ${profileCompletion.remainingRequiredCount} required ${profileCompletion.remainingRequiredCount === 1 ? 'field' : 'fields'} remaining.`}
                  </p>
                </div>
              </div>

              <Button asChild size="sm" className="h-9 px-4 text-xs font-semibold gap-1.5 shrink-0 shadow-glow">
                <Link to="/student/profile-completion">
                  {profileCompletion.status === 'IN_PROGRESS' ? 'Continue Profile' : 'Complete Profile'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </Button>
            </div>

            <div className="flex items-center gap-3">
              <Progress value={profileCompletion.percentage} className="h-2 flex-1" />
              <span className="text-xs font-semibold text-primary shrink-0">
                {profileCompletion.percentage}%
              </span>
            </div>
          </motion.div>
        )}

        {/* Main Grid: Student ID Card + Stats & Meal Rating */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* LEFT: Official Student ID Card Component */}
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="lg:col-span-5 space-y-3 sm:space-y-4"
          >
            <Card className="bg-card border-border shadow-xl overflow-hidden">
              <CardHeader className="p-3.5 sm:p-4 pb-2 sm:pb-3 border-b border-border/50 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-foreground flex items-center gap-2 text-sm sm:text-base">
                    <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
                    Official Student ID Card
                  </CardTitle>
                  <CardDescription className="text-[11px] sm:text-xs text-muted-foreground mt-0.5">
                    Your official resident badge & credential.
                  </CardDescription>
                </div>
                <span className="text-[10px] sm:text-xs text-muted-foreground font-mono bg-secondary/70 px-2 py-0.5 rounded border border-border/40">
                  {studentData?.student_code || ''}
                </span>
              </CardHeader>
              <CardContent className="p-3 sm:p-4 pt-3 space-y-3 sm:space-y-4">
                {showCardSkeleton ? (
                  <div className="space-y-3 py-2">
                    <Skeleton className="h-56 w-full rounded-xl" />
                    <div className="grid grid-cols-2 gap-2">
                      <Skeleton className="h-9 rounded-xl" />
                      <Skeleton className="h-9 rounded-xl" />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-center py-0.5">
                      <StudentIDCard
                        ref={idCardRef}
                        name={studentData?.name || user?.name || 'Resident'}
                        email={studentData?.email || user?.email || ''}
                        username={studentData?.username || user?.username || 'resident'}
                        roomNo={studentData?.room_no || 'Not Assigned'}
                        hostel={studentData?.hostel || 'Hostel'}
                        fees={studentData?.fees ?? 0}
                        startDate={studentData?.start_date}
                        profilePhoto={studentData?.profile_photo || profile?.profilePhoto || undefined}
                        studentCode={studentData?.student_code ?? undefined}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:gap-2.5 pt-0.5">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleDownloadIDCard}
                        className="h-9 sm:h-10 rounded-xl bg-secondary/80 hover:bg-secondary border-border text-foreground font-semibold text-xs flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm hover:border-primary/40 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
                        Download PNG
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handlePrintIDCard}
                        className="h-9 sm:h-10 rounded-xl bg-secondary/80 hover:bg-secondary border-border text-foreground font-semibold text-xs flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm hover:border-primary/40 transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary" />
                        Print ID Card
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </motion.div>

          {/* RIGHT: Stats Grid & Meal Rating */}
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="lg:col-span-7 space-y-5 sm:space-y-6"
          >
            {showStatsSkeleton ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {[1, 2, 3, 4].map((idx) => (
                  <Skeleton key={idx} className="h-24 rounded-xl" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {statCards.map((stat, index) => (
                  <StatCard
                    key={stat.title}
                    title={stat.title}
                    value={stat.value}
                    icon={stat.icon}
                    color={stat.color}
                    bg={stat.bg}
                    index={index}
                  />
                ))}
              </div>
            )}

            {showMealWidget ? (
              <MealRatingWidget />
            ) : (
              <Skeleton className="h-44 w-full rounded-xl" />
            )}

            <HostelIssuesCard
              hostelKey={studentData?.hostel ?? profile?.hostel ?? null}
              enabled={Boolean(user && user.role === 'student')}
              onOpenBoard={handleOpenIssuesBoard}
            />
          </motion.div>
        </div>
      </div>

      <CommunityIssuesModal
        open={issuesModalOpen}
        onOpenChange={(next) => {
          setIssuesModalOpen(next);
          if (!next) setSelectedIssueId(null);
        }}
        hostelKey={studentData?.hostel ?? profile?.hostel ?? null}
        initialIssueId={selectedIssueId}
      />
    </DashboardLayout>
  );
}
