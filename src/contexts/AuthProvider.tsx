import { useEffect, useState, useMemo, useCallback, ReactNode } from 'react';
import { api, getSocket, disconnectSocket, performSilentRefresh } from '@/lib/api';
import {
  clearAuthTokens,
  getAccessToken,
  getFallbackRefreshToken,
  hasRecoverableSession,
  setAuthTokens,
  subscribeAuthSync,
} from '@/lib/authTokenStore';
import { queryClient } from '@/lib/queryClient';
import { settingsService } from '@/services/api/settings.service';
import { getErrorMessage } from '@/utils/errorHandling';
import {
  AuthActionError,
  AuthContext,
  GoogleSignInResult,
  PolicyStatusSummary,
  Profile,
  SignUpInput,
  User,
} from './authContextInstance';

const clearTenantCache = () => {
  try {
    sessionStorage.removeItem('selectedHostelId');
    sessionStorage.removeItem('selectedHostel');
    sessionStorage.removeItem('selectedOrganizationId');
    localStorage.removeItem('selectedHostelId');
    localStorage.removeItem('selectedOrganizationId');
    localStorage.removeItem('cached_hostel_branches');
    localStorage.removeItem('cached_hostel_scope');
    localStorage.removeItem('current_auth_scope');
    settingsService.clearCache();
    queryClient.clear();
  } catch {
    // ignore storage errors
  }
};

interface BackendUserRecord {
  _id?: string;
  id?: string;
  name: string;
  email: string;
  username?: string;
  role: string;
  profilePhoto?: string;
  isSuperAdmin?: boolean;
  isPrimaryAdmin?: boolean;
  is_primary?: boolean;
  activeOrganizationId?: string | null;
  activeHostelId?: string | null;
}

interface BackendStudentRecord {
  _id?: string;
  id?: string;
  name: string;
  email?: string | null;
  username?: string | null;
  profilePhoto?: string;
  roomNo?: string | null;
  room_no?: string | null;
  fees?: number | null;
  hostel?: string | null;
  hostelId?: string | null;
  organizationId?: string | null;
}

interface AuthSessionPayload {
  accessToken: string;
  refreshToken: string;
  user: BackendUserRecord;
  student?: BackendStudentRecord | null;
  organization?: { _id?: string; id?: string; name?: string } | null;
  features?: Record<string, boolean>;
  policyStatus?: PolicyStatusSummary | null;
}

interface ApiErrorShape {
  message?: string;
  response?: {
    data?: {
      message?: string;
      status?: string;
      isLocked?: boolean;
      lockMinutes?: number;
      remainingAttempts?: number;
      code?: string;
      requiresMfa?: boolean;
      mfaToken?: string;
      destinationMasked?: string;
    };
  };
}

// Batch all auth fields into one object so login/logout triggers 1 re-render, not 6.
interface AuthState {
  user: User | null;
  isAdmin: boolean;
  isWarden: boolean;
  isSuperAdmin: boolean;
  isPrimaryAdmin: boolean;
  profile: Profile | null;
  policyStatus: PolicyStatusSummary | null;
  features: Record<string, boolean>;
  hasExplicitFeatures: boolean;
}

const CORE_SAFE_FEATURES = ['student_management', 'room_management', 'fee_management', 'reports'] as const;

const LOGGED_OUT_STATE: AuthState = {
  user: null,
  isAdmin: false,
  isWarden: false,
  isSuperAdmin: false,
  isPrimaryAdmin: false,
  profile: null,
  policyStatus: null,
  features: {},
  hasExplicitFeatures: false,
};

// SECURITY NOTE: `isAdmin` / `isPrimaryAdmin` below are UX-only hints used to show
// or hide UI. They are never the source of truth for authorization. All access is
// enforced server-side by row-level security policies (via the has_role() helper)
// and by JWT + role checks inside edge functions.

export function AuthProvider({ children }: { children: ReactNode }) {
  // Single state object — batches all fields into one update → 1 re-render on login/logout
  const [authState, setAuthState] = useState<AuthState>(LOGGED_OUT_STATE);
  const [loading, setLoading] = useState<boolean>(() => hasRecoverableSession());

  const { user, isAdmin, isWarden, isSuperAdmin, isPrimaryAdmin, profile, policyStatus, features } = authState;

  const hasFeature = useCallback((featureKey: string): boolean => {
    if (authState.isSuperAdmin || authState.user?.isSuperAdmin || authState.user?.role === 'super_admin') {
      return true;
    }
    if (authState.hasExplicitFeatures) {
      return Boolean(authState.features[featureKey]);
    }
    // Legacy fallback: preserve only core safe defaults when backend response lacks a features object
    if (authState.isAdmin || authState.isWarden) {
      return (CORE_SAFE_FEATURES as readonly string[]).includes(featureKey);
    }
    return false;
  }, [authState]);

  const fetchProfile = useCallback(async () => {
    try {
      const response = await api.get('/auth/me');
      if (response.data?.success) {
        const { user: userData, student, organization, features: userFeatures, policyStatus: resolvedPolicyStatus } = response.data as {
          user: BackendUserRecord;
          student?: BackendStudentRecord | null;
          organization?: { _id?: string; id?: string; name?: string } | null;
          features?: Record<string, boolean>;
          policyStatus?: PolicyStatusSummary | null;
        };

        const resolvedOrgId = userData.activeOrganizationId || student?.organizationId || organization?._id || organization?.id || null;
        const resolvedHostelId = userData.activeHostelId || student?.hostelId || null;

        const mappedUser: User = {
          id: userData._id || userData.id || '',
          name: userData.name,
          email: userData.email,
          username: userData.username,
          role: userData.role,
          isSuperAdmin: userData.isSuperAdmin || userData.role === 'super_admin',
          isAdmin: userData.role === 'admin' || userData.role === 'super_admin' || !!userData.isSuperAdmin,
          isWarden: userData.role === 'warden',
          organizationId: resolvedOrgId ? String(resolvedOrgId) : null,
          organizationName: organization?.name || null,
          activeHostelId: resolvedHostelId ? String(resolvedHostelId) : null,
        };

        localStorage.setItem('current_auth_scope', `${mappedUser.id}:${mappedUser.organizationId || 'none'}`);

        const newProfile: Profile = student
          ? {
              id: student._id || student.id || '',
              user_id: userData._id || userData.id || '',
              name: student.name,
              email: student.email ?? null,
              username: student.username ?? null,
              profilePhoto: student.profilePhoto,
              room_no: student.roomNo || student.room_no || null,
              fees: student.fees ?? null,
              hostel: student.hostel || null,
              hostelId: student.hostelId ? String(student.hostelId) : null,
              organizationId: student.organizationId ? String(student.organizationId) : null,
            }
          : {
              id: userData._id || userData.id || '',
              user_id: userData._id || userData.id || '',
              name: userData.name,
              email: userData.email,
              username: userData.username ?? null,
              profilePhoto: userData.profilePhoto,
              organizationId: resolvedOrgId ? String(resolvedOrgId) : null,
            };

        if (userData.role === 'student' && resolvedPolicyStatus) {
          queryClient.setQueryData(['student-policy-status', mappedUser.id], resolvedPolicyStatus);
        }

        // Single setState → 1 re-render
        const hasExplicitFeatures = Boolean(userFeatures && typeof userFeatures === 'object');
        setAuthState({
          user: mappedUser,
          isSuperAdmin: userData.role === 'super_admin' || !!userData.isSuperAdmin,
          isAdmin: userData.role === 'admin' || userData.role === 'super_admin' || !!userData.isSuperAdmin,
          isWarden: userData.role === 'warden',
          isPrimaryAdmin: Boolean(userData.isPrimaryAdmin ?? userData.is_primary ?? (userData.role === 'super_admin' || userData.isSuperAdmin)),
          profile: newProfile,
          policyStatus: resolvedPolicyStatus ?? null,
          features: hasExplicitFeatures && userFeatures ? userFeatures : {},
          hasExplicitFeatures,
        });

        // Connect Socket.io client lazily so landing routes never preload vendor-socket
        void getSocket()
          .then((socket) => {
            socket.connect();
            if (userData.role === 'student' && student) {
              socket.emit('join:hostel', student.hostel);
            }
          })
          .catch((socketErr) => {
            console.warn('Socket connection failed, offline capability active:', socketErr);
          });
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
      clearAuthTokens(false);
      setAuthState(LOGGED_OUT_STATE);
      disconnectSocket();
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (getAccessToken() || hasRecoverableSession()) {
      await fetchProfile();
    }
  }, [fetchProfile]);

  const updatePolicyStatus = useCallback((nextStatus: PolicyStatusSummary | null) => {
    setAuthState((prev) => {
      if (prev.user?.id && nextStatus) {
        queryClient.setQueryData(['student-policy-status', prev.user.id], nextStatus);
      }
      return {
        ...prev,
        policyStatus: nextStatus,
      };
    });
  }, []);

  useEffect(() => {
    const initAuth = async () => {
      if (hasRecoverableSession()) {
        try {
          if (!getAccessToken()) {
            await performSilentRefresh();
          }
          await fetchProfile();
        } catch {
          clearAuthTokens(false);
          setAuthState(LOGGED_OUT_STATE);
        }
      }
      setLoading(false);
    };

    initAuth();

    // Listen for unauthorized events, policy gate blocks, and cross-tab signout sync
    const handleUnauthorized = () => {
      clearAuthTokens(false);
      clearTenantCache();
      setAuthState(LOGGED_OUT_STATE);
      disconnectSocket();
    };

    const handlePolicyRequired = (evt: Event) => {
      const detail = (evt as CustomEvent<{ pendingCategories?: string[] }>).detail;
      const pendingStatus: PolicyStatusSummary = {
        allAccepted: false,
        requiresAcceptance: true,
        notReadyBypass: false,
        pendingCount: Array.isArray(detail?.pendingCategories) ? detail.pendingCategories.length : undefined,
      };
      setAuthState((prev) => {
        if (prev.user?.id) {
          queryClient.setQueryData(['student-policy-status', prev.user.id], pendingStatus);
        }
        return {
          ...prev,
          policyStatus: pendingStatus,
        };
      });
    };

    const unsubscribeSync = subscribeAuthSync(
      () => {
        clearTenantCache();
        setAuthState(LOGGED_OUT_STATE);
        disconnectSocket();
      },
      () => {
        if (!getAccessToken() && hasRecoverableSession()) {
          void (async () => {
            try {
              await performSilentRefresh();
              await fetchProfile();
            } catch {
              // Ignore transient cross-tab sync failure if cookie isn't available
            }
          })();
        }
      }
    );

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    window.addEventListener('auth:policy_acceptance_required', handlePolicyRequired);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
      window.removeEventListener('auth:policy_acceptance_required', handlePolicyRequired);
      unsubscribeSync();
    };
  }, [fetchProfile]);

  const handleAuthSuccess = useCallback((data: AuthSessionPayload): User => {
    const { accessToken, refreshToken, user: userData, student, organization, policyStatus: resolvedPolicyStatus } = data;
    clearTenantCache();
    setAuthTokens(accessToken, refreshToken);

    const resolvedOrgId = userData.activeOrganizationId || student?.organizationId || organization?._id || organization?.id || null;
    const resolvedHostelId = userData.activeHostelId || student?.hostelId || null;

    const mappedUser: User = {
      id: userData._id || userData.id || '',
      name: userData.name,
      email: userData.email,
      username: userData.username,
      role: userData.role,
      isSuperAdmin: userData.role === 'super_admin' || !!userData.isSuperAdmin,
      isAdmin: userData.role === 'admin' || userData.role === 'super_admin' || !!userData.isSuperAdmin,
      isWarden: userData.role === 'warden',
      organizationId: resolvedOrgId ? String(resolvedOrgId) : null,
      organizationName: organization?.name || null,
      activeHostelId: resolvedHostelId ? String(resolvedHostelId) : null,
    };

    localStorage.setItem('current_auth_scope', `${mappedUser.id}:${mappedUser.organizationId || 'none'}`);

    const newProfile: Profile = student
      ? {
          id: student._id || student.id || '',
          user_id: userData._id || userData.id || '',
          name: student.name,
          email: student.email ?? null,
          username: student.username ?? null,
          profilePhoto: student.profilePhoto,
          room_no: student.roomNo || student.room_no || null,
          fees: student.fees ?? null,
          hostel: student.hostel || null,
          hostelId: student.hostelId ? String(student.hostelId) : null,
          organizationId: student.organizationId ? String(student.organizationId) : null,
        }
      : {
          id: userData._id || userData.id || '',
          user_id: userData._id || userData.id || '',
          name: userData.name,
          email: userData.email,
          username: userData.username ?? null,
          profilePhoto: userData.profilePhoto,
          organizationId: resolvedOrgId ? String(resolvedOrgId) : null,
        };

    if (userData.role === 'student' && resolvedPolicyStatus) {
      queryClient.setQueryData(['student-policy-status', mappedUser.id], resolvedPolicyStatus);
    }

    // Single setState → 1 re-render on login
    const hasExplicitFeatures = Boolean(data.features && typeof data.features === 'object');
    setAuthState({
      user: mappedUser,
      isSuperAdmin: userData.role === 'super_admin' || !!userData.isSuperAdmin,
      isAdmin: userData.role === 'admin' || userData.role === 'super_admin' || !!userData.isSuperAdmin,
      isWarden: userData.role === 'warden',
      isPrimaryAdmin: Boolean(userData.isPrimaryAdmin ?? userData.is_primary ?? (userData.role === 'super_admin' || userData.isSuperAdmin)),
      profile: newProfile,
      policyStatus: resolvedPolicyStatus ?? null,
      features: hasExplicitFeatures && data.features ? data.features : {},
      hasExplicitFeatures,
    });

    // Connect Socket lazily
    void getSocket()
      .then((socket) => {
        socket.connect();
        if (userData.role === 'student' && student?.hostel) {
          socket.emit('join:hostel', student.hostel);
        }
      })
      .catch((socketErr) => {
        console.warn('Socket connection failed:', socketErr);
      });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('auth:login_success'));
    }

    return mappedUser;
  }, []);

  const signIn = useCallback(async (
    identifier: string,
    password: string,
    portalOrIsAdmin: 'super_admin' | 'admin' | 'student' | boolean = 'student'
  ): Promise<{ error: AuthActionError | null; user?: User; policyStatus?: PolicyStatusSummary | null }> => {
    try {
      let endpoint = '/auth/login';
      let requestedPortal = 'STUDENT';

      if (typeof portalOrIsAdmin === 'boolean') {
        endpoint = portalOrIsAdmin ? '/auth/admin/login' : '/auth/login';
        requestedPortal = portalOrIsAdmin ? 'ADMIN' : 'STUDENT';
      } else if (portalOrIsAdmin === 'super_admin' || (portalOrIsAdmin as string) === 'superadmin') {
        endpoint = '/auth/super-admin/login';
        requestedPortal = 'SUPER_ADMIN';
      } else if (portalOrIsAdmin === 'admin') {
        endpoint = '/auth/admin/login';
        requestedPortal = 'ADMIN';
      } else {
        endpoint = '/auth/login';
        requestedPortal = 'STUDENT';
      }

      const response = await api.post(endpoint, {
        email: identifier,
        username: identifier,
        password,
        portal: requestedPortal,
      });

      if (response.data?.requiresMfa || response.data?.mfaRequired) {
        const masked = response.data.destinationMasked || response.data.emailMasked;
        const errorObj: AuthActionError = new Error(response.data.message || 'MFA verification required');
        errorObj.code = 'MFA_REQUIRED';
        errorObj.requiresMfa = true;
        errorObj.mfaToken = response.data.mfaToken;
        errorObj.destinationMasked = masked;
        const mfaResult = {
          error: errorObj,
          requiresMfa: true,
          mfaRequired: true,
          mfaToken: response.data.mfaToken as string | undefined,
          destinationMasked: masked as string | undefined,
        };
        return mfaResult;
      }

      if (response.data?.success) {
        const mappedUser = handleAuthSuccess(response.data);
        if (response.data.features === undefined) {
          await fetchProfile();
        }
        return { error: null, user: mappedUser, policyStatus: response.data.policyStatus ?? null };
      }
      return { error: new Error('Login failed') };
    } catch (err: unknown) {
      const data = (err as ApiErrorShape).response?.data;
      const errorObj: AuthActionError = new Error(getErrorMessage(err, 'Login failed'));
      errorObj.isLocked = data?.isLocked;
      errorObj.lockMinutes = data?.lockMinutes;
      errorObj.remainingAttempts = data?.remainingAttempts;
      errorObj.code = data?.code;
      errorObj.requiresMfa = data?.requiresMfa;
      errorObj.mfaToken = data?.mfaToken;
      errorObj.destinationMasked = data?.destinationMasked;
      return { error: errorObj };
    }
  }, [fetchProfile, handleAuthSuccess]);

  const verifyMfa = useCallback(async (
    mfaToken: string,
    otp: string,
    portal: 'super_admin' | 'admin' | 'student' = 'student'
  ): Promise<{ error: AuthActionError | null; user?: User; policyStatus?: PolicyStatusSummary | null }> => {
    try {
      const requestedPortal =
        portal === 'super_admin' ? 'SUPER_ADMIN' : portal === 'admin' ? 'ADMIN' : 'STUDENT';
      const response = await api.post('/auth/verify-mfa', {
        mfaToken,
        otp: otp.trim(),
        portal: requestedPortal,
      });
      if (response.data?.success && response.data?.accessToken) {
        const mappedUser = handleAuthSuccess(response.data);
        if (response.data.features === undefined) {
          await fetchProfile();
        }
        return { error: null, user: mappedUser, policyStatus: response.data.policyStatus ?? null };
      }
      return { error: new Error(response.data?.message || 'Verification failed') };
    } catch (err: unknown) {
      return { error: new Error(getErrorMessage(err, 'Invalid or expired verification code')) };
    }
  }, [fetchProfile, handleAuthSuccess]);

  const exchangeOAuthCode = useCallback(async (
    code: string
  ): Promise<{ error: AuthActionError | null; user?: User; policyStatus?: PolicyStatusSummary | null }> => {
    try {
      const response = await api.post('/auth/oauth/exchange', { code });
      if (response.data?.requiresMfa || response.data?.mfaRequired) {
        const masked = response.data.destinationMasked || response.data.emailMasked;
        const errorObj: AuthActionError = new Error(response.data.message || 'MFA verification required');
        errorObj.code = 'MFA_REQUIRED';
        errorObj.requiresMfa = true;
        errorObj.mfaToken = response.data.mfaToken;
        errorObj.destinationMasked = masked;
        const mfaResult = {
          error: errorObj,
          requiresMfa: true,
          mfaRequired: true,
          mfaToken: response.data.mfaToken as string | undefined,
          destinationMasked: masked as string | undefined,
        };
        return mfaResult;
      }
      if (response.data?.success && response.data?.accessToken) {
        const mappedUser = handleAuthSuccess(response.data);
        if (response.data.features === undefined) {
          await fetchProfile();
        }
        return { error: null, user: mappedUser, policyStatus: response.data.policyStatus ?? null };
      }
      return { error: new Error(response.data?.message || 'OAuth code exchange failed') };
    } catch (err: unknown) {
      return { error: new Error(getErrorMessage(err, 'OAuth authentication failed')) };
    }
  }, [fetchProfile, handleAuthSuccess]);

  const signInWithGoogle = useCallback(async (
    credential: string,
    portal: 'super_admin' | 'admin' | 'student' = 'student'
  ): Promise<GoogleSignInResult> => {
    try {
      const response = await api.post('/auth/google', {
        credential,
        portal: portal.toUpperCase(),
      });
      const data = response.data;

      if (data?.status === 'pending_approval') {
        return {
          error: null,
          status: 'pending_approval',
          message: data.message,
          pendingUser: data.user,
        };
      }

      if (data?.status === 'approved' && data.canCompleteSetup) {
        return {
          error: null,
          status: 'approved',
          canCompleteSetup: true,
          setupToken: data.setupToken,
          googleProfile: data.googleProfile,
        };
      }

      if (data?.status === 'new_resident') {
        return {
          error: null,
          status: 'new_resident',
          requiresInitialDetails: true,
          googleProfile: data.googleProfile,
        };
      }

      if (data?.requiresMfa || data?.mfaRequired) {
        const masked = data.destinationMasked || data.emailMasked;
        const errorObj: AuthActionError = new Error(data.message || 'MFA verification required');
        errorObj.code = 'MFA_REQUIRED';
        errorObj.requiresMfa = true;
        errorObj.mfaToken = data.mfaToken;
        errorObj.destinationMasked = masked;
        const mfaResult: GoogleSignInResult = {
          error: errorObj,
          status: 'mfa_required',
          message: data.message,
        };
        return mfaResult;
      }

      if (data?.status === 'rejected') {
        return {
          error: new Error(data.message || 'Registration request was declined by hostel administration.'),
          status: 'rejected',
        };
      }

      if (data?.success && (data?.status === 'active' || !data?.status)) {
        const mappedUser = handleAuthSuccess(data);
        if (data.features === undefined) {
          await fetchProfile();
        }
        return { error: null, user: mappedUser, policyStatus: data.policyStatus ?? null, status: 'active' };
      }

      return { error: new Error(data?.message || 'Google authentication failed') };
    } catch (err: unknown) {
      const data = (err as ApiErrorShape).response?.data;
      const errorObj: AuthActionError = new Error(getErrorMessage(err, 'Google authentication failed'));
      return { error: errorObj, status: data?.status };
    }
  }, [fetchProfile, handleAuthSuccess]);

  const requestGoogleRegistration = useCallback(async (payload: {
    credential: string;
    name?: string;
    phone?: string;
    hostel?: string;
  }): Promise<{ error: AuthActionError | null; message?: string; status?: string }> => {
    try {
      const response = await api.post('/auth/request-google-registration', payload);
      if (response.data?.success) {
        return { error: null, message: response.data.message, status: response.data.status };
      }
      return { error: new Error('Failed to submit registration request') };
    } catch (err: unknown) {
      return { error: new Error(getErrorMessage(err, 'Failed to submit registration request')) };
    }
  }, []);

  const completeGoogleSetup = useCallback(async (payload: {
    setupToken: string;
    username: string;
    password: string;
  }): Promise<{ error: AuthActionError | null; user?: User; policyStatus?: PolicyStatusSummary | null }> => {
    try {
      const response = await api.post('/auth/complete-google-setup', payload);
      if (response.data?.success) {
        const mappedUser = handleAuthSuccess(response.data);
        if (response.data.features === undefined) {
          await fetchProfile();
        }
        return { error: null, user: mappedUser, policyStatus: response.data.policyStatus ?? null };
      }
      return { error: new Error('Profile setup failed') };
    } catch (err: unknown) {
      return { error: new Error(getErrorMessage(err, 'Profile setup failed')) };
    }
  }, [fetchProfile, handleAuthSuccess]);

  const signUp = useCallback(async (payload: SignUpInput): Promise<{ error: AuthActionError | null; user?: User }> => {
    try {
      const endpoint = payload.role === 'admin' ? '/auth/register-admin' : '/auth/register';
      const response = await api.post(endpoint, payload);

      if (response.data?.success) {
        const mappedUser = handleAuthSuccess(response.data);
        return { error: null, user: mappedUser };
      }
      return { error: new Error('Signup failed') };
    } catch (err: unknown) {
      return { error: new Error(getErrorMessage(err, 'Signup failed')) };
    }
  }, [handleAuthSuccess]);

  const signOut = useCallback(async () => {
    try {
      const refreshToken = getFallbackRefreshToken();
      await api.post('/auth/logout', refreshToken ? { refreshToken } : {});
    } catch (err) {
      console.error('Logout error (non-fatal):', err);
    } finally {
      clearAuthTokens();
      clearTenantCache();
      // Single setState → 1 re-render on logout
      setAuthState(LOGGED_OUT_STATE);
      disconnectSocket();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('auth:logout'));
      }
    }
  }, []);

  const authContextValue = useMemo(() => ({
    user,
    loading,
    isAdmin,
    isWarden,
    isSuperAdmin,
    isPrimaryAdmin,
    profile,
    policyStatus,
    features,
    hasFeature,
    signIn,
    verifyMfa,
    exchangeOAuthCode,
    signInWithGoogle,
    requestGoogleRegistration,
    completeGoogleSetup,
    signUp,
    signOut,
    refreshProfile,
    updatePolicyStatus,
  }), [
    user,
    loading,
    isAdmin,
    isWarden,
    isSuperAdmin,
    isPrimaryAdmin,
    profile,
    policyStatus,
    features,
    hasFeature,
    signIn,
    verifyMfa,
    exchangeOAuthCode,
    signInWithGoogle,
    requestGoogleRegistration,
    completeGoogleSetup,
    signUp,
    signOut,
    refreshProfile,
    updatePolicyStatus,
  ]);

  return (
    <AuthContext.Provider value={authContextValue}>
      {children}
    </AuthContext.Provider>
  );
}
