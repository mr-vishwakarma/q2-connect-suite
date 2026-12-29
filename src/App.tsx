import { Suspense, lazy } from 'react';
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { BrowserRouter, Routes, Route, Outlet, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useHostel } from "@/contexts/HostelContext";
import { useFeatureUsageTracker } from "@/hooks/useFeatureUsage";
import { AuthProvider } from "@/contexts/AuthProvider";
import { HostelProvider } from "@/contexts/HostelProvider";
import ScrollToTop from "@/components/ScrollToTop";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";
import { GlobalErrorBoundary } from "@/components/common/GlobalErrorBoundary";
import { PageErrorBoundary } from "@/components/common/PageErrorBoundary";
import { OfflineBanner } from "@/components/common/OfflineBanner";
import { SeoHead } from "@/components/seo/SeoHead";
import Index from "./pages/Index";

const RouteLoadingFallback = () => (
  <div className="flex h-screen w-full items-center justify-center bg-background">
    <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
  </div>
);

function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { user, isSuperAdmin, isAdmin, isWarden, loading, policyStatus } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
          <div className="h-2 w-24 rounded-full bg-muted animate-pulse" />
        </div>
      </div>
    );
  }

  if (user && location.pathname === '/login' && location.search.includes('role=')) {
    return <>{children}</>;
  }

  if (user) {
    if (isSuperAdmin || user.role === 'super_admin' || user.isSuperAdmin) {
      return <Navigate to="/super-admin/dashboard" replace />;
    }
    if (isAdmin || isWarden || user.role === 'admin' || user.role === 'warden') {
      return <Navigate to="/admin/dashboard" replace />;
    }
    if (policyStatus && (!policyStatus.allAccepted || policyStatus.requiresAcceptance)) {
      return <Navigate to="/student/document-acceptance" replace />;
    }
    return <Navigate to="/student/dashboard" replace />;
  }

  return <>{children}</>;
}

const ProtectedAdminRoute = lazy(() =>
  import("@/components/auth/ProtectedAdminRoute").then((m) => ({ default: m.ProtectedAdminRoute }))
);
const AdminOnlyRoute = lazy(() =>
  import("@/components/auth/ProtectedAdminRoute").then((m) => ({ default: m.AdminOnlyRoute }))
);
const FeatureRoute = lazy(() =>
  import("@/components/auth/ProtectedAdminRoute").then((m) => ({ default: m.FeatureRoute }))
);
const ProtectedStudentRoute = lazy(() =>
  import("@/components/auth/ProtectedStudentRoute").then((m) => ({ default: m.ProtectedStudentRoute }))
);
const ProtectedSuperAdminRoute = lazy(() =>
  import("@/components/auth/ProtectedSuperAdminRoute").then((m) => ({ default: m.ProtectedSuperAdminRoute }))
);
const AdminLayout = lazy(() =>
  import("@/components/admin/AdminLayout").then((m) => ({ default: m.AdminLayout }))
);
const SuperAdminLayout = lazy(() =>
  import("@/components/super-admin/SuperAdminLayout").then((m) => ({ default: m.SuperAdminLayout }))
);

const About = lazy(() => import("./pages/About"));
const Contact = lazy(() => import("./pages/Contact"));
const ConnectWithUs = lazy(() => import("./pages/ConnectWithUs"));
const Login = lazy(() => import("./pages/Login"));
const Unauthorized = lazy(() => import("./pages/Unauthorized"));
const OurTeam = lazy(() => import("./pages/OurTeam"));
const HostelsDirectory = lazy(() => import("./pages/HostelsDirectory"));
const HostelPublicDetail = lazy(() => import("./pages/HostelPublicDetail"));
const HostelManagementSystem = lazy(() => import("./pages/HostelManagementSystem"));
const HostelIdentityPage = lazy(() => import("./pages/HostelIdentityPage"));
const HostelPublicProfile = lazy(() => import("./pages/admin/HostelPublicProfile"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const OAuthCallback = lazy(() => import("./pages/OAuthCallback"));
const PolicyAcceptanceGate = lazy(() => import("./pages/student/PolicyAcceptanceGate"));
const StudentDashboard = lazy(() => import("./pages/student/StudentDashboard"));
const Profile = lazy(() => import("./pages/student/Profile"));
const ProfileCompletion = lazy(() => import("./pages/student/ProfileCompletion"));
const MessOff = lazy(() => import("./pages/student/MessOff"));
const Complaints = lazy(() => import("./pages/student/Complaints"));
const Suggestions = lazy(() => import("./pages/student/Suggestions"));
const Laundry = lazy(() => import("./pages/student/Laundry"));
const FeeHistory = lazy(() => import("./pages/student/FeeHistory"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminAnalytics = lazy(() => import("./pages/admin/AdminAnalytics"));
const RegisterStudent = lazy(() => import("./pages/admin/RegisterStudent"));
const AdminComplaints = lazy(() => import("./pages/admin/AdminComplaints"));
const AdminSuggestions = lazy(() => import("./pages/admin/AdminSuggestions"));
const AllStudents = lazy(() => import("./pages/admin/AllStudents"));
const StudentDetail = lazy(() => import("./pages/admin/StudentDetail"));
const AdminSupportTickets = lazy(() => import("./pages/admin/SupportTickets"));
const AdminManagement = lazy(() => import("./pages/admin/AdminManagement"));
const AdminAlerts = lazy(() => import("./pages/admin/AdminAlerts"));
const FeeManagement = lazy(() => import("./pages/admin/FeeManagement"));
const Billing = lazy(() => import("./pages/admin/Billing"));
const RoomManagement = lazy(() => import("./pages/admin/RoomManagement"));
const AdminSettings = lazy(() => import("./pages/admin/Settings"));
const Notifications = lazy(() => import("./pages/admin/Notifications"));
const LeaveRequests = lazy(() => import("./pages/admin/LeaveRequests"));
const LaundryManagement = lazy(() => import("./pages/admin/LaundryManagement"));
const ExpenseManagement = lazy(() => import("./pages/admin/ExpenseManagement"));
const CashflowAnalyzer = lazy(() => import("./pages/admin/CashflowAnalyzer"));
const AttendanceManagement = lazy(() => import("./pages/admin/AttendanceManagement"));
const RegistrationFormBuilder = lazy(() => import("./pages/admin/RegistrationFormBuilder"));
const NotFound = lazy(() => import("./pages/NotFound"));
const SuperAdminDashboard = lazy(() => import("./pages/super-admin/SuperAdminDashboard"));
const OrganizationList = lazy(() => import("./pages/super-admin/OrganizationList"));
const OrganizationDetail = lazy(() => import("./pages/super-admin/OrganizationDetail"));
const HostelList = lazy(() => import("./pages/super-admin/HostelList"));
const UserManagement = lazy(() => import("./pages/super-admin/UserManagement"));
const PlanManagement = lazy(() => import("./pages/super-admin/PlanManagement"));
const SubscriptionManagement = lazy(() => import("./pages/super-admin/SubscriptionManagement"));
const CouponsVouchers = lazy(() => import("./pages/super-admin/CouponsVouchers"));
const FeatureCatalog = lazy(() => import("./pages/super-admin/FeatureCatalog"));
const PlatformAnalytics = lazy(() => import("./pages/super-admin/PlatformAnalytics"));
const AuditLogsView = lazy(() => import("./pages/super-admin/AuditLogsView"));
const SecurityCenter = lazy(() => import("./pages/super-admin/SecurityCenter"));
const ImpersonationCenter = lazy(() => import("./pages/super-admin/ImpersonationCenter"));
const SystemHealth = lazy(() => import("./pages/super-admin/SystemHealth"));
const CustomizationRequests = lazy(() => import("./pages/super-admin/CustomizationRequests"));
const SuperAdminSupportTickets = lazy(() => import("./pages/super-admin/SupportTickets"));
const PlatformReports = lazy(() => import("./pages/super-admin/PlatformReports"));
const PlatformSettings = lazy(() => import("./pages/super-admin/PlatformSettings"));
const VerifyReceiptPage = lazy(() => import("./pages/verify/VerifyReceiptPage"));

const adminTitles: Record<string, string> = {
  "/admin/dashboard": "",
  "/admin/analytics": "Analytics",
  "/admin/register-student": "Register Student",
  "/admin/registration-form": "Student Registration Form",
  "/admin/complaints": "Complaints",
  "/admin/suggestions": "Suggestions",
  "/admin/students": "All Students",
  "/admin/alerts": "Alerts & Reminders",
  "/admin/admin-management": "Admin Management",
  "/admin/fees": "Fee Management",
  "/admin/billing": "SaaS Billing & Subscriptions",
  "/admin/rooms": "Room Management",
  "/admin/attendance": "Attendance & Gate Passes",
  "/admin/expenses": "Expense Tracker",
  "/admin/cashflow": "Cashflow & P&L",
  "/admin/leave-requests": "Leave Requests",
  "/admin/laundry": "Laundry Management",
  "/admin/support": "Support Tickets",
  "/admin/settings": "Settings",
  "/admin/hostel-profile": "Complete Hostel Profile",
  "/admin/notifications": "Notifications",
};

const superAdminTitles: Record<string, string> = {
  "/super-admin/dashboard": "SaaS Control Center",
  "/super-admin/analytics": "Platform Analytics",
  "/super-admin/organizations": "Tenant Organizations",
  "/super-admin/hostels": "Global Hostel Properties",
  "/super-admin/users": "Global User Management",
  "/super-admin/plans": "Subscription Plans",
  "/super-admin/subscriptions": "Tenant Subscriptions",
  "/super-admin/features": "Feature Catalog",
  "/super-admin/customization-requests": "Customization Requests",
  "/super-admin/support": "Support Tickets",
  "/super-admin/audit-logs": "Audit & Compliance Logs",
  "/super-admin/security": "Security Center",
  "/super-admin/impersonation": "Controlled Impersonation",
  "/super-admin/system-health": "System Health",
  "/super-admin/reports": "Platform Reports & Exports",
  "/super-admin/settings": "Platform Settings",
};

function StudentShell() {
  const location = useLocation();
  useFeatureUsageTracker(true);
  return (
    <ProtectedStudentRoute>
      <SeoHead
        title="Student Portal | Hosteliq"
        description="Hosteliq Student Resident Portal"
        noIndex
      />
      <PageErrorBoundary key={location.pathname} pageName="Student Portal">
        <Outlet />
      </PageErrorBoundary>
    </ProtectedStudentRoute>
  );
}

function AdminShell() {
  const location = useLocation();
  useFeatureUsageTracker(true);
  const { user, isAdmin, isWarden } = useAuth();
  const { selectedHostel, currentBranch, isLoading: hostelLoading } = useHostel();
  const isWardenOnly = (isWarden || user?.role === "warden") && !isAdmin && !user?.isSuperAdmin && user?.role !== "super_admin";
  const isDashboard = location.pathname === "/admin/dashboard";
  const isTitleLoading = isDashboard && hostelLoading && !currentBranch;
  const resolvedBranchTitle = currentBranch
    ? (currentBranch.name?.trim() || currentBranch.code || "Branch name not configured")
    : (selectedHostel || "Branch not assigned");
  const title = isDashboard
    ? resolvedBranchTitle
    : location.pathname.startsWith("/admin/students/")
      ? "Student Profile"
      : (adminTitles[location.pathname] ?? "Admin Panel");
  const subtitle = isDashboard ? (isWardenOnly ? "Warden Dashboard" : "Manager Dashboard") : undefined;

  return (
    <ProtectedAdminRoute>
      <SeoHead
        title={`${title} | Hosteliq Admin`}
        description="Hosteliq Hostel Admin Portal"
        noIndex
      />
      <AdminLayout
        title={title}
        subtitle={subtitle}
        isTitleLoading={isTitleLoading}
        headerVariant={isDashboard ? 'dashboard' : 'default'}
      >
        <PageErrorBoundary key={location.pathname} pageName="Admin Portal">
          <Outlet />
        </PageErrorBoundary>
      </AdminLayout>
    </ProtectedAdminRoute>
  );
}

function SuperAdminShell() {
  const location = useLocation();
  useFeatureUsageTracker(true);
  const title = superAdminTitles[location.pathname] ?? "Super Admin";

  return (
    <ProtectedSuperAdminRoute>
      <SeoHead
        title={`${title} | Hosteliq Super Admin`}
        description="Hosteliq Super Admin Control Center"
        noIndex
      />
      <SuperAdminLayout title={title}>
        <PageErrorBoundary key={location.pathname} pageName="Super Admin Portal">
          <Outlet />
        </PageErrorBoundary>
      </SuperAdminLayout>
    </ProtectedSuperAdminRoute>
  );
}

const App = () => (
  <GlobalErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
      <AuthProvider>
        <HostelProvider>
          <OfflineBanner />
          <ToastContainer position="top-right" autoClose={3000} theme="dark" />
          <BrowserRouter>
            <SmoothScrollProvider>
              <ScrollToTop />
              <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<PublicOnlyRoute><Index /></PublicOnlyRoute>} />
              <Route path="/hostels" element={<HostelsDirectory />} />
              <Route path="/hostels/city/:citySlug" element={<HostelsDirectory />} />
              <Route path="/hostels/:slug" element={<HostelPublicDetail />} />
              <Route path="/hostel-management-system" element={<HostelManagementSystem />} />
              <Route path="/about" element={<PublicOnlyRoute><About /></PublicOnlyRoute>} />
              <Route path="/contact" element={<PublicOnlyRoute><Contact /></PublicOnlyRoute>} />
              <Route path="/our-team" element={<PublicOnlyRoute><OurTeam /></PublicOnlyRoute>} />
              <Route path="/connect" element={<PublicOnlyRoute><ConnectWithUs /></PublicOnlyRoute>} />
              <Route path="/login" element={<PublicOnlyRoute><Login /></PublicOnlyRoute>} />
              <Route path="/signup" element={<Navigate to="/connect" replace />} />
              <Route path="/register" element={<Navigate to="/connect" replace />} />
              <Route path="/admin/login" element={<Navigate to="/login?role=admin" replace />} />
              <Route path="/student/login" element={<Navigate to="/login?role=student" replace />} />
              <Route path="/super-admin/login" element={<Navigate to="/login?role=super_admin" replace />} />
              <Route path="/superadmin/login" element={<Navigate to="/login?role=super_admin" replace />} />
              <Route path="/register-admin" element={<Navigate to="/connect" replace />} />
              <Route path="/forgot-password" element={<PublicOnlyRoute><ForgotPassword /></PublicOnlyRoute>} />
              <Route path="/reset-password" element={<PublicOnlyRoute><ResetPassword /></PublicOnlyRoute>} />
              <Route path="/auth/google/callback" element={<OAuthCallback />} />
              <Route path="/unauthorized" element={<Unauthorized />} />
              <Route path="/verify-receipt" element={<VerifyReceiptPage />} />
              <Route path="/receipts/verify/:receiptNo" element={<VerifyReceiptPage />} />

              {/* Student Protected Routes */}
              <Route path="/student" element={<StudentShell />}>
                <Route index element={<Navigate to="/student/dashboard" replace />} />
                <Route path="document-acceptance" element={<PolicyAcceptanceGate />} />
                <Route path="accept-policies" element={<Navigate to="/student/document-acceptance" replace />} />
                <Route path="dashboard" element={<StudentDashboard />} />
                <Route path="profile" element={<Profile />} />
                <Route path="profile-completion" element={<ProfileCompletion />} />
                <Route path="mess-off" element={<MessOff />} />
                <Route path="complaints" element={<Complaints />} />
                <Route path="suggestions" element={<Suggestions />} />
                <Route path="laundry" element={<Laundry />} />
                <Route path="fee-history" element={<FeeHistory />} />
              </Route>

              {/* Tenant Hostel Admin & Warden Protected Routes */}
              <Route path="/admin" element={<AdminShell />}>
                <Route index element={<Navigate to="/admin/dashboard" replace />} />
                <Route path="dashboard" element={<AdminDashboard />} />
                <Route path="analytics" element={<AdminOnlyRoute><AdminAnalytics /></AdminOnlyRoute>} />
                <Route path="register-student" element={<FeatureRoute featureKey="student_management"><RegisterStudent /></FeatureRoute>} />
                <Route path="registration-form" element={<AdminOnlyRoute><RegistrationFormBuilder /></AdminOnlyRoute>} />
                <Route path="complaints" element={<FeatureRoute featureKey="complaints"><AdminComplaints /></FeatureRoute>} />
                <Route path="suggestions" element={<FeatureRoute featureKey="complaints"><AdminSuggestions /></FeatureRoute>} />
                <Route path="students" element={<FeatureRoute featureKey="student_management"><AllStudents /></FeatureRoute>} />
                <Route path="students/:id" element={<FeatureRoute featureKey="student_management"><StudentDetail /></FeatureRoute>} />
                <Route path="support" element={<AdminSupportTickets />} />
                <Route path="alerts" element={<FeatureRoute featureKey="fee_management"><AdminAlerts /></FeatureRoute>} />
                <Route path="admin-management" element={<AdminOnlyRoute><AdminManagement /></AdminOnlyRoute>} />
                <Route path="admins" element={<Navigate to="/admin/admin-management" replace />} />
                <Route path="fees" element={<FeatureRoute featureKey="fee_management"><FeeManagement /></FeatureRoute>} />
                <Route path="payments" element={<Navigate to="/admin/fees" replace />} />
                <Route path="billing" element={<AdminOnlyRoute><Billing /></AdminOnlyRoute>} />
                <Route path="rooms" element={<FeatureRoute featureKey="room_management"><RoomManagement /></FeatureRoute>} />
                <Route path="attendance" element={<FeatureRoute featureKey="attendance"><AttendanceManagement /></FeatureRoute>} />
                <Route path="expenses" element={<AdminOnlyRoute><ExpenseManagement /></AdminOnlyRoute>} />
                <Route path="cashflow" element={<AdminOnlyRoute><CashflowAnalyzer /></AdminOnlyRoute>} />
                <Route path="leave-requests" element={<FeatureRoute featureKey="mess_management"><LeaveRequests /></FeatureRoute>} />
                <Route path="laundry" element={<FeatureRoute featureKey="laundry"><LaundryManagement /></FeatureRoute>} />
                <Route path="settings" element={<AdminSettings />} />
                <Route path="hostel-profile" element={<AdminOnlyRoute><HostelPublicProfile /></AdminOnlyRoute>} />
                <Route path="notifications" element={<FeatureRoute featureKey="notifications"><Notifications /></FeatureRoute>} />
              </Route>

              {/* Platform Super Admin Protected Routes */}
              <Route path="/super-admin" element={<SuperAdminShell />}>
                <Route index element={<Navigate to="/super-admin/dashboard" replace />} />
                <Route path="dashboard" element={<SuperAdminDashboard />} />
                <Route path="analytics" element={<PlatformAnalytics />} />
                <Route path="organizations" element={<OrganizationList />} />
                <Route path="organizations/:id" element={<OrganizationDetail />} />
                <Route path="hostels" element={<HostelList />} />
                <Route path="users" element={<UserManagement />} />
                <Route path="plans" element={<PlanManagement />} />
                <Route path="subscriptions" element={<SubscriptionManagement />} />
                <Route path="vouchers" element={<CouponsVouchers />} />
                <Route path="features" element={<FeatureCatalog />} />
                <Route path="customization-requests" element={<CustomizationRequests />} />
                <Route path="support" element={<SuperAdminSupportTickets />} />
                <Route path="audit-logs" element={<AuditLogsView />} />
                <Route path="security" element={<SecurityCenter />} />
                <Route path="impersonation" element={<ImpersonationCenter />} />
                <Route path="system-health" element={<SystemHealth />} />
                <Route path="reports" element={<PlatformReports />} />
                <Route path="settings" element={<PlatformSettings />} />
              </Route>

              {/* Dynamic Root-Level Hostel Identity Page (e.g. hosteliq.in/indeyes) — strictly placed after ALL explicit routes */}
              <Route path="/:hostelSlug" element={<HostelIdentityPage />} />

              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
            </SmoothScrollProvider>
          </BrowserRouter>
        </HostelProvider>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
  </GlobalErrorBoundary>
);

export default App;

