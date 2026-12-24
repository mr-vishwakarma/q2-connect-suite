import React, { useContext, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { api, API_URL } from '@/lib/api';
import { setAuthTokens } from '@/lib/authTokenStore';
import { AuthContext, AuthContextType, PolicyStatusSummary, User } from '@/contexts/authContextInstance';
import { getErrorMessage } from '@/utils/errorHandling';

/**
 * Client-Side OAuth Callback Handler
 * Seamlessly handles redirects to /auth/google/callback:
 * - If oauth_code is present, redeems via POST /api/auth/oauth/exchange and strips query params
 * - If code is present, forwards to backend OAuth callback exchange
 * - If error is present, surfaces message on /login
 * - Legacy URL query tokens are intentionally rejected for security
 */
const isSafeReturnTo = (target: string | null | undefined): target is string =>
  Boolean(target && target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\'));

export const OAuthCallback: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const auth = useContext(AuthContext) as
    | (AuthContextType & {
        exchangeOAuthCode?: (
          code: string
        ) => Promise<{
          error: Error | null;
          user?: User;
          policyStatus?: PolicyStatusSummary | null;
          requiresMfa?: boolean;
          mfaRequired?: boolean;
          mfaToken?: string;
          destinationMasked?: string;
        }>;
      })
    | undefined;
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;

    const oauthCode = searchParams.get('oauth_code');
    const code = searchParams.get('code');
    const error = searchParams.get('error');
    const returnTo = searchParams.get('returnTo');

    const navigatePostLogin = (loggedUser?: User | null, policyStatus?: PolicyStatusSummary | null) => {
      if (isSafeReturnTo(returnTo)) {
        navigate(returnTo, { replace: true });
        return;
      }
      const role = loggedUser?.role;
      if (loggedUser?.isSuperAdmin || role === 'super_admin') {
        navigate('/super-admin/dashboard', { replace: true });
      } else if (role === 'admin' || role === 'warden') {
        navigate('/admin/dashboard', { replace: true });
      } else if (policyStatus && (!policyStatus.allAccepted || policyStatus.requiresAcceptance)) {
        navigate('/student/document-acceptance', { replace: true });
      } else if (loggedUser) {
        navigate('/student/dashboard', { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
    };

    if (error) {
      handledRef.current = true;
      navigate(`/login?error=${encodeURIComponent(error)}`, { replace: true });
      return;
    }

    if (oauthCode) {
      handledRef.current = true;
      window.history.replaceState({}, document.title, window.location.pathname);

      const redeem = async () => {
        try {
          if (auth?.exchangeOAuthCode) {
            const result = await auth.exchangeOAuthCode(oauthCode);
            if (result.error) {
              const authErr = result.error as {
                code?: string;
                requiresMfa?: boolean;
                mfaToken?: string;
                destinationMasked?: string;
              };
              if (authErr.code === 'MFA_REQUIRED' || authErr.requiresMfa || result.requiresMfa || result.mfaRequired) {
                navigate('/login', {
                  replace: true,
                  state: {
                    mfaRequired: true,
                    mfaToken: authErr.mfaToken || result.mfaToken,
                    destinationMasked: authErr.destinationMasked || result.destinationMasked,
                  },
                });
                return;
              }
              throw result.error;
            }
            navigatePostLogin(result.user, result.policyStatus);
          } else {
            const res = await api.post('/auth/oauth/exchange', { code: oauthCode });
            if (res.data?.mfaRequired || res.data?.requiresMfa) {
              navigate('/login', {
                replace: true,
                state: {
                  mfaRequired: true,
                  mfaToken: res.data.mfaToken,
                  destinationMasked: res.data.emailMasked || res.data.destinationMasked,
                },
              });
              return;
            }
            if (!res.data?.success || !res.data?.accessToken) {
              throw new Error(res.data?.message || 'OAuth exchange failed');
            }
            setAuthTokens(res.data.accessToken, res.data.refreshToken || null);
            await auth?.refreshProfile?.();
            navigatePostLogin(res.data.user, res.data.policyStatus);
          }
        } catch (err: unknown) {
          const msg = getErrorMessage(err, 'Google authentication failed');
          navigate(`/login?error=${encodeURIComponent(msg)}`, { replace: true });
        }
      };

      void redeem();
      return;
    }

    if (code) {
      handledRef.current = true;
      // Authorization code needs exchange on backend
      const baseApi = API_URL.replace(/\/+$/, '');
      const backendCallback = `${baseApi}/auth/google/callback?${searchParams.toString()}`;
      window.location.href = backendCallback;
      return;
    }

    // Default fallback
    handledRef.current = true;
    navigate('/login', { replace: true });
  }, [searchParams, navigate, auth]);

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background">
      <div className="text-center space-y-4">
        <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin mx-auto" />
        <p className="text-sm text-muted-foreground font-medium">Completing secure authentication with Google...</p>
      </div>
    </div>
  );
};

export default OAuthCallback;
