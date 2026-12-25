import { useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { AlertCircle, ArrowLeft, Building2, Clock, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SeoHead } from '@/components/seo/SeoHead';
import { HostelIdentityView } from '@/components/hostel-identity/HostelIdentityView';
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
  const blockedAsSystemRoute = !normalizedSlug || isReservedSlug(normalizedSlug) || !isValidSlugCandidate(normalizedSlug);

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
        className="min-h-screen w-full bg-[#07070b] text-white"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-3">
            <Skeleton className="w-9 h-9 rounded-lg bg-white/10" />
            <Skeleton className="h-4 w-36 bg-white/10" />
          </div>
          <Skeleton className="h-9 w-20 rounded-full bg-primary/30" />
        </div>
        <Skeleton className="h-64 w-full rounded-none bg-white/5" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 -mt-12 space-y-6">
          <div className="flex items-end gap-4">
            <Skeleton className="w-24 h-24 rounded-2xl bg-white/15 shrink-0" />
            <div className="space-y-2.5 flex-1">
              <Skeleton className="h-5 w-32 rounded-full bg-white/10" />
              <Skeleton className="h-9 w-64 sm:w-96 bg-white/10" />
              <Skeleton className="h-4 w-full max-w-md bg-white/10" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl bg-white/10" />
            ))}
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
        <div className="min-h-screen w-full bg-[#07070b] text-white flex items-center justify-center px-4">
          <div className="max-w-md w-full rounded-2xl border border-white/10 bg-[#0e0f15] p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto text-slate-300">
              <Building2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-white">Hostel Page Not Found</h1>
              <p className="text-sm text-slate-400">
                No published hostel is registered at <span className="font-mono text-slate-200">/{normalizedSlug}</span>.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
              <Button asChild className="bg-primary hover:bg-primary/90">
                <Link to="/">
                  <ArrowLeft className="w-4 h-4 mr-1.5" />
                  Back to Hosteliq
                </Link>
              </Button>
              <Button asChild variant="outline" className="border-white/15 bg-white/5 text-white">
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
        <div className="min-h-screen w-full bg-[#07070b] text-white flex items-center justify-center px-4">
          <div className="max-w-md w-full rounded-2xl border border-white/10 bg-[#0e0f15] p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-300">
              <Clock className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-white">
                {state.name ? `${state.name}` : 'Hostel Page'} is {isUnpub ? 'Unavailable' : 'Coming Soon'}
              </h1>
              <p className="text-sm text-slate-400">
                {isUnpub
                  ? 'This hostel identity page is currently unpublished by the administrator.'
                  : 'This hostel profile is still being completed. Students can still sign in directly below.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
              <Button asChild className="bg-primary hover:bg-primary/90">
                <Link to="/login">Student Login</Link>
              </Button>
              <Button asChild variant="outline" className="border-white/15 bg-white/5 text-white">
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
      <div className="min-h-screen w-full bg-[#07070b] text-white flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-2xl border border-red-500/30 bg-[#140b0d] p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto" aria-hidden="true" />
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-white">Unable to Load Hostel Page</h1>
            <p className="text-sm text-slate-300">{state.message}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setRetryKey((k) => k + 1)}
            className="border-red-500/40 text-red-200 hover:bg-red-500/15 gap-2"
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
    (data.description ? data.description.slice(0, 155) : `Official student welcome page for ${data.name} on Hosteliq.`);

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
