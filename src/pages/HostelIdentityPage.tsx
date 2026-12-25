import { useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { AlertCircle, ArrowLeft, Building2, Clock, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SeoHead } from '@/components/seo/SeoHead';
import { HostelIdentityView } from '@/components/hostel-identity/HostelIdentityView';
import '@/styles/hostelIdentity.css';
import {
  publicIdentityService,
  type PublicHostelIdentity,
} from '@/services/api/publicIdentity.service';
import { isReservedSlug, isValidSlugCandidate } from '@/utils/hostelSlug';
import NotFound from './NotFound';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'redirect'; toSlug: string }
  | { kind: 'ready'; data: PublicHostelIdentity; isPreview: boolean }
  | { kind: 'not_found' }
  | { kind: 'unpublished'; name?: string }
  | { kind: 'incomplete'; name?: string }
  | { kind: 'error'; message: string };

export default function HostelIdentityPage() {
  const { hostelSlug } = useParams<{ hostelSlug: string }>();
  const [searchParams] = useSearchParams();
  const previewMode = searchParams.get('preview'); // 'owner' | 'super-admin'
  const orgIdParam = searchParams.get('orgId');
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [retryKey, setRetryKey] = useState(0);

  const normalizedSlug = (hostelSlug || '').trim().toLowerCase();
  const blockedAsSystemRoute =
    !normalizedSlug || isReservedSlug(normalizedSlug) || !isValidSlugCandidate(normalizedSlug);

  useEffect(() => {
    if (blockedAsSystemRoute) return;

    let cancelled = false;
    setState({ kind: 'loading' });

    const load = async () => {
      try {
        if (previewMode === 'owner') {
          const data = await publicIdentityService.previewOwnerProfile();
          if (!cancelled) setState({ kind: 'ready', data, isPreview: true });
          return;
        }
        if (previewMode === 'super-admin' && orgIdParam) {
          const data = await publicIdentityService.previewSuperAdminIdentity(orgIdParam);
          if (!cancelled) setState({ kind: 'ready', data, isPreview: true });
          return;
        }

        const res = await publicIdentityService.getPublicBySlug(normalizedSlug);
        if (cancelled) return;
        if (res.redirectToSlug && res.redirectToSlug !== normalizedSlug) {
          setState({ kind: 'redirect', toSlug: res.redirectToSlug });
          return;
        }
        if (res.success && res.data) {
          setState({ kind: 'ready', data: res.data, isPreview: false });
          return;
        }
        setState({ kind: 'not_found' });
      } catch (err) {
        if (cancelled) return;
        if (axios.isAxiosError(err)) {
          const status = err.response?.status;
          const code = err.response?.data?.code;
          const name = err.response?.data?.name;
          if (status === 404 || code === 'HOSTEL_NOT_FOUND') {
            setState({ kind: 'not_found' });
            return;
          }
          if (status === 403 && code === 'HOSTEL_UNPUBLISHED') {
            setState({ kind: 'unpublished', name });
            return;
          }
          if (status === 403 && code === 'HOSTEL_INCOMPLETE') {
            setState({ kind: 'incomplete', name });
            return;
          }
        }
        setState({
          kind: 'error',
          message: 'We could not load this hostel page right now. Please try again.',
        });
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [blockedAsSystemRoute, normalizedSlug, previewMode, orgIdParam, retryKey]);

  if (blockedAsSystemRoute) {
    return <NotFound />;
  }

  if (state.kind === 'redirect') {
    return <Navigate to={`/${state.toSlug}`} replace />;
  }

  if (state.kind === 'loading') {
    return (
      <div
        role="status"
        aria-label="Loading hostel identity page"
        className="hi-editorial min-h-screen w-full"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 sm:h-[76px] flex items-center justify-between border-b border-[var(--hi-border)]">
          <div className="flex items-center gap-3">
            <Skeleton className="w-9 h-9 rounded-lg bg-[#143d2b]/10" />
            <Skeleton className="h-5 w-40 bg-[#143d2b]/10" />
          </div>
          <Skeleton className="h-9 w-28 rounded-md bg-[#143d2b]/15" />
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-16 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <Skeleton className="h-3 w-36 bg-[#b89b5e]/25" />
            <Skeleton className="h-14 w-full max-w-md bg-[#143d2b]/12" />
            <Skeleton className="h-14 w-3/4 max-w-sm bg-[#143d2b]/10" />
            <Skeleton className="h-4 w-full max-w-lg bg-[#143d2b]/10" />
            <div className="flex gap-3 pt-2">
              <Skeleton className="h-12 w-40 rounded-md bg-[#143d2b]/20" />
              <Skeleton className="h-12 w-36 rounded-md bg-[#143d2b]/10" />
            </div>
          </div>
          <div className="lg:col-span-6">
            <Skeleton className="aspect-[4/3] w-full rounded-[1.75rem] bg-[#143d2b]/10" />
          </div>
        </div>
      </div>
    );
  }

  if (state.kind === 'not_found') {
    return (
      <>
        <SeoHead
          title="Hostel Not Found | Hosteliq"
          description="The requested hostel page could not be found on Hosteliq."
          noIndex
        />
        <div className="hi-editorial min-h-screen w-full flex items-center justify-center px-4">
          <div className="hi-section-card max-w-md w-full rounded-3xl p-8 sm:p-10 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#143d2b]/8 border border-[var(--hi-border)] flex items-center justify-center mx-auto text-[var(--hi-primary)]">
              <Building2 className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <p className="hi-eyebrow">Not Found</p>
              <h1 className="hi-serif text-3xl font-semibold text-[var(--hi-primary)]">
                Hostel Page Not Found
              </h1>
              <p className="text-sm text-[var(--hi-muted)]">
                No published hostel is registered at{' '}
                <span className="font-mono font-medium text-[var(--hi-ink)]">/{normalizedSlug}</span>.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
              <Button asChild className="hi-btn-primary border-0">
                <Link to="/">
                  <ArrowLeft className="w-4 h-4 mr-1.5" />
                  Back to Hosteliq
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="border-[var(--hi-border)] bg-white text-[var(--hi-primary)] hover:bg-[var(--hi-surface-alt)]"
              >
                <Link to="/login">Go to Login</Link>
              </Button>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (state.kind === 'unpublished' || state.kind === 'incomplete') {
    const isUnpub = state.kind === 'unpublished';
    return (
      <>
        <SeoHead
          title={`${state.name || 'Hostel'} — Unavailable | Hosteliq`}
          description="This hostel identity page is not currently published."
          noIndex
        />
        <div className="hi-editorial min-h-screen w-full flex items-center justify-center px-4">
          <div className="hi-section-card max-w-md w-full rounded-3xl p-8 sm:p-10 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#b89b5e]/15 border border-[#b89b5e]/30 flex items-center justify-center mx-auto text-[#8a6d30]">
              <Clock className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <p className="hi-eyebrow">{isUnpub ? 'Unavailable' : 'Coming Soon'}</p>
              <h1 className="hi-serif text-3xl font-semibold text-[var(--hi-primary)] leading-tight">
                {state.name || 'Hostel Page'} is {isUnpub ? 'Unavailable' : 'Coming Soon'}
              </h1>
              <p className="text-sm text-[var(--hi-muted)]">
                {isUnpub
                  ? 'This hostel identity page is currently unpublished by the administrator.'
                  : 'This hostel profile is still being completed. Students can still sign in directly below.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
              <Button asChild className="hi-btn-primary border-0">
                <Link to="/login">Student Login</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="border-[var(--hi-border)] bg-white text-[var(--hi-primary)] hover:bg-[var(--hi-surface-alt)]"
              >
                <Link to="/">Hosteliq Home</Link>
              </Button>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (state.kind === 'error') {
    return (
      <div className="hi-editorial min-h-screen w-full flex items-center justify-center px-4">
        <div className="hi-section-card max-w-md w-full rounded-3xl p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-red-600 mx-auto" aria-hidden="true" />
          <div className="space-y-1.5">
            <h1 className="hi-serif text-2xl font-semibold text-[var(--hi-primary)]">
              Unable to Load Hostel Page
            </h1>
            <p className="text-sm text-[var(--hi-muted)]">{state.message}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setRetryKey((k) => k + 1)}
            className="border-[var(--hi-border)] text-[var(--hi-primary)] hover:bg-[var(--hi-surface-alt)] gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  const { data, isPreview } = state;
  const metaDesc =
    data.tagline ||
    (data.description
      ? data.description.slice(0, 155)
      : `Official student welcome page for ${data.name} on Hosteliq.`);

  return (
    <>
      <SeoHead
        title={`${data.name} | Powered by Hosteliq`}
        description={metaDesc}
        canonicalPath={`/${data.slug}`}
        ogImage={data.coverImage || data.logo || undefined}
        noIndex={isPreview}
      />
      <HostelIdentityView identity={data} isPreview={isPreview} />
    </>
  );
}
