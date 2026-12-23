import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, CheckCircle2, ShieldCheck, ArrowRight, AlertCircle } from 'lucide-react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { api } from '@/lib/api';
import { clearAuthTokens } from '@/lib/authTokenStore';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const linkType = searchParams.get('type');
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isVerifyingToken, setIsVerifyingToken] = useState(Boolean(token));
  const [tokenInfo, setTokenInfo] = useState<{
    valid: boolean;
    expired?: boolean;
    isActivation?: boolean;
    role?: string;
    username?: string | null;
    name?: string | null;
    emailMasked?: string;
    message?: string;
  } | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [completedPortalRole, setCompletedPortalRole] = useState<string>('student');
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    // Clear local in-memory session state without broadcasting cross-tab signout
    clearAuthTokens(false);
  }, []);

  useEffect(() => {
    let active = true;
    if (!token) {
      setIsVerifyingToken(false);
      return;
    }

    setIsVerifyingToken(true);
    api
      .get('/auth/password/verify', { params: { token: token.trim() } })
      .then((res) => {
        if (!active) return;
        const d = res.data;
        setTokenInfo({
          valid: Boolean(d?.valid),
          expired: Boolean(d?.expired),
          isActivation: Boolean(d?.isActivation || linkType === 'activation'),
          role: d?.role,
          username: d?.username,
          name: d?.name,
          emailMasked: d?.emailMasked,
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const errData = (err as {
          response?: { data?: { expired?: boolean; isActivation?: boolean; message?: string } };
        })?.response?.data;
        setTokenInfo({
          valid: false,
          expired: Boolean(errData?.expired),
          isActivation: Boolean(errData?.isActivation || linkType === 'activation'),
          message:
            errData?.message ||
            'Invalid or expired link. Please request a new reset link or contact your administrator.',
        });
      })
      .finally(() => {
        if (active) setIsVerifyingToken(false);
      });

    return () => {
      active = false;
    };
  }, [token, linkType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!token) {
      setErrorMsg('Invalid or missing reset token');
      toast.error('Invalid or missing reset token');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match');
      toast.error('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long');
      toast.error('Password must be at least 6 characters long');
      return;
    }

    setIsLoading(true);
    setExpiredNotice(null);

    try {
      const response = await api.post('/auth/password/reset', {
        token: token.trim(),
        newPassword: password,
        confirmPassword,
      });

      if (response.data?.success) {
        const portal =
          response.data?.data?.portalRole ||
          (['admin', 'warden', 'staff', 'accountant'].includes(tokenInfo?.role || '') ? 'admin' : 'student');
        setCompletedPortalRole(portal);
        setIsSuccess(true);
        toast.success(
          tokenInfo?.isActivation || linkType === 'activation'
            ? 'Account activated! You can now sign in with your password.'
            : 'Your password has been reset. You can continue to log in.'
        );
      }
    } catch (error: unknown) {
      const errObj = error as {
        response?: { data?: { expired?: boolean; isActivation?: boolean; message?: string } };
      };
      if (errObj.response?.data?.expired) {
        const msg =
          errObj.response.data.message ||
          (errObj.response.data.isActivation
            ? 'This activation link has expired. Please ask your Super Admin or Hostel Administrator to resend your invitation.'
            : 'This reset link has expired. A fresh reset link has been sent to your email.');
        setExpiredNotice(msg);
        if (errObj.response.data.isActivation) {
          toast.error(msg, { autoClose: 10000 });
        } else {
          toast.info(msg, { autoClose: 10000 });
        }
      } else {
        const msg = errObj.response?.data?.message || 'Failed to update password. Please request a new link.';
        setErrorMsg(msg);
        toast.error(msg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const loginTargetUrl =
    completedPortalRole === 'admin'
      ? '/login?role=admin'
      : completedPortalRole === 'super_admin'
      ? '/login?role=super_admin'
      : '/login?role=student';

  if (isSuccess) {
    const wasActivation = Boolean(tokenInfo?.isActivation || linkType === 'activation');
    return (
      <AuthLayout
        heading={wasActivation ? 'Account activated' : 'Password reset complete'}
        subheading={
          wasActivation
            ? 'Your password is set and your Hosteliq account is ready'
            : 'Your account credentials have been successfully updated'
        }
        variant="default"
        glowColor="purple"
        footer={
          <p>
            Ready to log in?{' '}
            <Link
              to={loginTargetUrl}
              className="font-semibold text-purple-400 hover:text-purple-300 hover:underline transition-colors"
            >
              Sign in
            </Link>
          </p>
        }
      >
        <div className="text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>

          <div className="p-3.5 rounded-2xl bg-emerald-950/20 border border-emerald-500/20 text-emerald-300 text-xs text-left space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Security Verified</span>
            </div>
            <p className="text-emerald-300/80 leading-relaxed">
              Your password has been saved securely and the one-time setup link has been consumed. You can now sign in{tokenInfo?.username ? ` using username "${tokenInfo.username}"` : ''}.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              window.location.href = loginTargetUrl;
            }}
            className="w-full h-12 rounded-full bg-gradient-to-r from-[#8b5cf6] to-[#7c3aed] hover:from-[#9d4edd] hover:to-[#8b5cf6] text-white font-semibold text-sm transition-all shadow-[0_0_20px_rgba(139,92,246,0.35)] flex items-center justify-center gap-2"
          >
            <span>Continue to Sign In</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (isVerifyingToken) {
    return (
      <AuthLayout
        heading="Verifying link"
        subheading="Checking your one-time security link..."
        variant="default"
        glowColor="purple"
      >
        <div className="py-8 flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-2 border-purple-500/30 border-t-purple-400 rounded-full animate-spin" />
          <p className="text-xs text-zinc-400">Validating security token...</p>
        </div>
      </AuthLayout>
    );
  }

  if (!token || (tokenInfo && !tokenInfo.valid)) {
    const isExpiredActivation = Boolean(tokenInfo?.expired && (tokenInfo?.isActivation || linkType === 'activation'));
    return (
      <AuthLayout
        heading={isExpiredActivation ? 'Invitation link expired' : 'Invalid or expired link'}
        subheading={
          isExpiredActivation
            ? 'This account activation invitation has expired'
            : 'This security link is invalid, expired, or has already been used'
        }
        variant="default"
        glowColor="purple"
        footer={
          <p>
            Return to{' '}
            <Link
              to="/login"
              className="font-semibold text-purple-400 hover:text-purple-300 hover:underline transition-colors"
            >
              Sign in
            </Link>
          </p>
        }
      >
        <div className="text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            {tokenInfo?.message ||
              'The link was either already used or expired. Please request a fresh password reset or ask your administrator to resend your invitation.'}
          </p>
          {!isExpiredActivation ? (
            <button
              type="button"
              onClick={() => navigate('/forgot-password')}
              className="w-full h-12 rounded-full bg-gradient-to-r from-[#8b5cf6] to-[#7c3aed] hover:from-[#9d4edd] hover:to-[#8b5cf6] text-white font-semibold text-sm transition-all shadow-[0_0_20px_rgba(139,92,246,0.35)]"
            >
              Request New Reset Link
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/login?role=admin')}
              className="w-full h-12 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm transition-all"
            >
              Go to Staff Sign In
            </button>
          )}
        </div>
      </AuthLayout>
    );
  }

  const isActivationFlow = Boolean(tokenInfo?.isActivation || linkType === 'activation');
  const roleLabel =
    tokenInfo?.role === 'warden'
      ? 'Warden'
      : tokenInfo?.role === 'admin'
      ? 'Hostel Admin'
      : tokenInfo?.role === 'super_admin'
      ? 'Super Admin'
      : 'Resident';

  return (
    <AuthLayout
      heading={isActivationFlow ? 'Set Your Password' : 'Set New Password'}
      subheading={
        isActivationFlow
          ? 'Create your personal password to activate your Hosteliq account'
          : 'Create a secure new password for your Hosteliq account'
      }
      variant="default"
      glowColor="purple"
      footer={
        <p>
          Remember your password?{' '}
          <Link
            to="/login"
            className="font-semibold text-purple-400 hover:text-purple-300 hover:underline transition-colors"
          >
            Sign in
          </Link>
        </p>
      }
    >
      {tokenInfo?.valid && (tokenInfo.username || tokenInfo.role) && (
        <div className="mb-4 p-3 rounded-2xl bg-purple-950/25 border border-purple-500/20 text-xs text-left space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400">Account</span>
            <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-semibold text-[11px]">
              {roleLabel}
            </span>
          </div>
          {tokenInfo.username && (
            <p className="text-zinc-200 font-medium">
              Username: <code className="font-mono text-purple-300">{tokenInfo.username}</code>
            </p>
          )}
          {tokenInfo.emailMasked && (
            <p className="text-zinc-400 text-[11px]">Verified email: {tokenInfo.emailMasked}</p>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-3 rounded-2xl bg-rose-950/40 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-300">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {expiredNotice && (
        <div className="mb-4 p-3 rounded-2xl bg-purple-950/30 border border-purple-500/30 text-xs text-purple-200">
          <p className="font-semibold mb-1">Fresh Reset Link Dispatched</p>
          <p className="text-purple-300/80 leading-relaxed">{expiredNotice}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 text-left" noValidate>
        <div className="space-y-1.5">
          <label htmlFor="reset-new-password" className="text-xs font-medium text-zinc-300 block">
            New Password
          </label>
          <div className="relative">
            <input
              id="reset-new-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="••••••••••••"
              required
              minLength={6}
              autoComplete="new-password"
              className="w-full h-12 pl-4 pr-12 rounded-2xl bg-[#181926]/90 border border-white/[0.08] focus:border-purple-500/60 focus:ring-2 focus:ring-purple-500/15 text-sm text-white placeholder:text-zinc-500 outline-none transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-1 focus:outline-none transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reset-confirm-password" className="text-xs font-medium text-zinc-300 block">
            Confirm New Password
          </label>
          <div className="relative">
            <input
              id="reset-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="••••••••••••"
              required
              minLength={6}
              autoComplete="new-password"
              className="w-full h-12 pl-4 pr-12 rounded-2xl bg-[#181926]/90 border border-white/[0.08] focus:border-purple-500/60 focus:ring-2 focus:ring-purple-500/15 text-sm text-white placeholder:text-zinc-500 outline-none transition-all"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-1 focus:outline-none transition-colors"
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="text-[11px] text-zinc-400 flex items-center justify-between px-1">
          <span>Minimum 6 characters required (8+ recommended)</span>
          <span className={password.length >= 8 ? 'text-emerald-400' : password.length >= 6 ? 'text-amber-400' : 'text-zinc-500'}>
            {password.length >= 8 ? 'Strong' : password.length >= 6 ? 'Acceptable' : `${password.length}/6`}
          </span>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="w-full h-12 rounded-full bg-gradient-to-r from-[#8b5cf6] to-[#7c3aed] hover:from-[#9d4edd] hover:to-[#8b5cf6] text-white font-semibold text-sm transition-all shadow-[0_0_20px_rgba(139,92,246,0.35)] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed mt-2 flex items-center justify-center gap-2"
        >
          {isLoading ? (
            <div className="flex items-center justify-center gap-2">
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>{isActivationFlow ? 'Activating account...' : 'Updating password...'}</span>
            </div>
          ) : (
            <span>{isActivationFlow ? 'Set Password & Activate' : 'Update Password'}</span>
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
