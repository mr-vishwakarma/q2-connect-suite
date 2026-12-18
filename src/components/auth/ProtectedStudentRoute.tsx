import { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { policyService } from "@/services/api/policy.service";
import { dashboardService } from "@/services/api";

interface ProtectedStudentRouteProps {
  children: ReactNode;
}

const ACCEPTANCE_GATE_ROUTES = ["/student/document-acceptance", "/student/accept-policies"];
const GATED_OPTIONAL_FEATURE_ROUTES = [
  "/student/complaints",
  "/student/suggestions",
  "/student/laundry",
  "/student/mess-off",
];

export function ProtectedStudentRoute({ children }: ProtectedStudentRouteProps) {
  const { user, loading, policyStatus: authPolicyStatus } = useAuth();
  const location = useLocation();

  const isOnAcceptanceGate = ACCEPTANCE_GATE_ROUTES.includes(location.pathname);
  const shouldFetchStatus = Boolean(
    !loading && user && user.role === "student" && !isOnAcceptanceGate
  );

  // Deduplicated & verified against authoritative backend status endpoint
  const {
    data: queriedPolicyStatus,
    isLoading: isCheckingPolicies,
    isError: isPolicyCheckError,
    refetch: refetchPolicyStatus,
  } = useQuery({
    queryKey: ["student-policy-status", user?.id],
    queryFn: async () => {
      try {
        return await policyService.getStudentStatus();
      } catch (err: unknown) {
        const apiErr = err as { response?: { data?: { code?: string } } };
        if (apiErr.response?.data?.code === "POLICY_ACCEPTANCE_REQUIRED") {
          return { allAccepted: false, requiresAcceptance: true };
        }
        // Fail closed on unexpected API/network failure instead of bypassing mandatory policies
        throw err;
      }
    },
    enabled: shouldFetchStatus && authPolicyStatus === null,
    initialData: authPolicyStatus ?? undefined,
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });

  const resolvedPolicyStatus = authPolicyStatus ?? queriedPolicyStatus;

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#090B12]">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login?role=student" replace />;
  }

  if (user.role !== "student") {
    return <Navigate to="/unauthorized" replace />;
  }

  // Wait for compliance verification before ever mounting StudentDashboard or protected routes
  if (!isOnAcceptanceGate && authPolicyStatus === null && isCheckingPolicies && !resolvedPolicyStatus) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#090B12]">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (!isOnAcceptanceGate && authPolicyStatus === null && isPolicyCheckError && !resolvedPolicyStatus) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center gap-4 bg-[#090B12] p-6 text-center">
        <AlertCircle className="w-10 h-10 text-amber-400" />
        <div className="space-y-1 max-w-md">
          <p className="text-sm font-semibold text-white">Unable to verify hostel document compliance</p>
          <p className="text-xs text-zinc-400">
            Please check your connection and retry before accessing the student portal.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => refetchPolicyStatus()} className="gap-2">
          <RefreshCw className="w-3.5 h-3.5" />
          Retry Verification
        </Button>
      </div>
    );
  }

  // Synchronous gate redirect BEFORE rendering any dashboard/portal child component
  if (!isOnAcceptanceGate && (!resolvedPolicyStatus || !resolvedPolicyStatus.allAccepted || resolvedPolicyStatus.requiresAcceptance)) {
    return <Navigate to="/student/document-acceptance" replace />;
  }

  // If student is already compliant on acceptance gate route, send them to dashboard cleanly
  if (isOnAcceptanceGate && resolvedPolicyStatus?.allAccepted && !resolvedPolicyStatus.requiresAcceptance) {
    return <Navigate to="/student/dashboard" replace />;
  }

  const isOptionalFeatureRoute = GATED_OPTIONAL_FEATURE_ROUTES.includes(location.pathname);

  return (
    <OptionalProfileCompletionGuard
      enabled={!isOnAcceptanceGate && isOptionalFeatureRoute && Boolean(resolvedPolicyStatus?.allAccepted)}
      userId={user.id}
      orgId={user.organizationId}
    >
      {children}
    </OptionalProfileCompletionGuard>
  );
}

function OptionalProfileCompletionGuard({
  enabled,
  userId,
  orgId,
  children,
}: {
  enabled: boolean;
  userId?: string;
  orgId?: string | null;
  children: ReactNode;
}) {
  const { data: dashData, isLoading } = useQuery({
    queryKey: ["student-dashboard", userId, orgId],
    queryFn: async () => {
      const res = await dashboardService.getStudentDashboard();
      if (!res.success || !res.data) throw new Error("Failed to check profile completion status");
      return res.data;
    },
    enabled,
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });

  if (!enabled) {
    return <>{children}</>;
  }

  if (isLoading && !dashData) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#090B12]">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const pc = dashData?.profileCompletion;
  if (
    pc?.enableProfileCompletion &&
    pc?.requireProfileCompletion &&
    (pc.status === "PENDING" || pc.status === "IN_PROGRESS" || pc.status === "NEEDS_UPDATE")
  ) {
    return <Navigate to="/student/profile-completion?reason=mandatory" replace />;
  }

  return <>{children}</>;
}
