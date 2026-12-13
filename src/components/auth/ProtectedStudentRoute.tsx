import { ReactNode, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { policyService } from "@/services/api/policy.service";

interface ProtectedStudentRouteProps {
  children: ReactNode;
}

export function ProtectedStudentRoute({ children }: ProtectedStudentRouteProps) {
  const { user, loading, policyStatus: authPolicyStatus } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isOnAcceptanceGate = location.pathname === "/student/accept-policies";
  const shouldFetchStatus = Boolean(
    !loading && user && user.role === "student" && !isOnAcceptanceGate
  );

  // Deduplicated & cached per student ID; pre-seeded by /auth/login and /auth/me when available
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
          return { allAccepted: false };
        }
        // Fail closed on unexpected API/network failure instead of bypassing mandatory policies
        throw err;
      }
    },
    enabled: shouldFetchStatus && authPolicyStatus === null,
    initialData: authPolicyStatus ?? undefined,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });

  const resolvedPolicyStatus = authPolicyStatus ?? queriedPolicyStatus;

  useEffect(() => {
    if (loading) return;

    if (!user) {
      navigate("/login?role=student", { replace: true });
      return;
    }

    if (user.role !== "student") {
      navigate("/unauthorized", { replace: true });
      return;
    }

    if (!isOnAcceptanceGate && resolvedPolicyStatus && !resolvedPolicyStatus.allAccepted) {
      navigate("/student/accept-policies", { replace: true });
    }
  }, [user, loading, navigate, isOnAcceptanceGate, resolvedPolicyStatus]);

  if (loading || (shouldFetchStatus && authPolicyStatus === null && isCheckingPolicies && !resolvedPolicyStatus)) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (shouldFetchStatus && authPolicyStatus === null && isPolicyCheckError && !resolvedPolicyStatus) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center gap-4 bg-background p-6 text-center">
        <AlertCircle className="w-10 h-10 text-amber-400" />
        <div className="space-y-1 max-w-md">
          <p className="text-sm font-semibold text-foreground">Unable to verify hostel document compliance</p>
          <p className="text-xs text-muted-foreground">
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

  if (!user || user.role !== "student") return null;

  return <>{children}</>;
}
