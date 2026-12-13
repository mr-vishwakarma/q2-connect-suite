import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { toast } from 'react-toastify';
import {
  FileText,
  FileCheck2,
  Shield,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Download,
  Image as ImageIcon,
  ChevronDown,
  ChevronUp,
  Lock,
  LogOut,
  Building2,
  RefreshCw,
  Loader2,
  ArrowRight,
  Maximize2,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { queryClient } from '@/lib/queryClient';
import { useHostel } from '@/contexts/HostelContext';
import { policyService, PolicyVersionItem } from '@/services/api/policy.service';
import { PolicyDocumentViewer } from '@/components/policies/PolicyDocumentViewer';
import { DocumentBlocksRenderer } from '@/components/policies/DocumentBlocksRenderer';
import { buildFormattedDownloadLines } from '@/utils/documentBlocks';
import { HosteliqLogo } from '@/components/common/HosteliqLogo';
import { getErrorMessage } from '@/utils/errorHandling';

type CategoryKey = 'RULES_AND_REGULATIONS' | 'HOSTEL_POLICIES' | 'TERMS_AND_CONDITIONS';

interface CategorySectionConfig {
  key: CategoryKey;
  orderLabel: string;
  title: string;
  summary: string;
  checkboxLabel: string;
  icon: typeof FileText;
}

const ORDERED_SECTIONS: CategorySectionConfig[] = [
  {
    key: 'RULES_AND_REGULATIONS',
    orderLabel: '01',
    title: 'Rules & Regulations',
    summary: 'Hostel timings, visitor rules, attendance, discipline, safety and living conduct.',
    checkboxLabel:
      'I have read and understood the Rules & Regulations, and I agree to follow the applicable hostel rules.',
    icon: FileText,
  },
  {
    key: 'HOSTEL_POLICIES',
    orderLabel: '02',
    title: 'Policies',
    summary: 'Fee schedules, security deposit rules, mess/laundry guidelines and privacy commitments.',
    checkboxLabel:
      'I have read and understood the hostel Policies, and I agree to comply with the applicable policies.',
    icon: Shield,
  },
  {
    key: 'TERMS_AND_CONDITIONS',
    orderLabel: '03',
    title: 'Terms & Conditions',
    summary: 'Accommodation agreement, payment obligations, property care and residency terms.',
    checkboxLabel:
      'I have read and understood the Terms & Conditions, and I agree to them.',
    icon: FileCheck2,
  },
];

export default function PolicyAcceptanceGate() {
  const { user, profile, signOut, updatePolicyStatus } = useAuth();
  const { selectedHostel, currentBranch } = useHostel();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [applicableVersions, setApplicableVersions] = useState<PolicyVersionItem[]>([]);
  const [acceptedCheckboxMap, setAcceptedCheckboxMap] = useState<Record<string, boolean>>({});
  const [finalDeclarationChecked, setFinalDeclarationChecked] = useState(false);

  const [expandedDocs, setExpandedDocs] = useState<Record<string, boolean>>({});
  const [showImagesMap, setShowImagesMap] = useState<Record<string, boolean>>({});
  const [signedUrlsMap, setSignedUrlsMap] = useState<Record<string, Record<number, string>>>({});
  const [loadingImagesMap, setLoadingImagesMap] = useState<Record<string, boolean>>({});
  const [viewingDoc, setViewingDoc] = useState<PolicyVersionItem | null>(null);

  const hostelDisplayName =
    currentBranch?.name || profile?.hostel || selectedHostel || 'Your Hostel';

  const fetchApplicablePolicies = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await policyService.getApplicablePolicies();

      if (res) {
        setApplicableVersions(res.applicableVersions || []);
        updatePolicyStatus({
          allAccepted: res.allAccepted,
          requiresAcceptance: res.requiresAcceptance ?? !res.allAccepted,
          notReadyBypass: res.notReadyBypass,
          pendingCount: res.pendingCategories?.length || 0,
        });

        if (res.allAccepted && !res.requiresAcceptance) {
          navigate('/student/dashboard', { replace: true });
          return;
        }

        // Strict requirement: unaccepted documents ALWAYS begin unchecked (false)
        const initialMap: Record<string, boolean> = {};
        (res.applicableVersions || []).forEach((v) => {
          if (v.isPublished && v.versionId) {
            initialMap[v.versionId] = Boolean(v.isAccepted);
          }
        });
        setAcceptedCheckboxMap(initialMap);
        setFinalDeclarationChecked(false);
      }
    } catch (err: unknown) {
      console.error('Failed to load applicable documents:', err);
      setErrorMsg(
        getErrorMessage(
          err,
          'Unable to load mandatory hostel documents. Please check your connection and retry.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [navigate, updatePolicyStatus]);

  useEffect(() => {
    fetchApplicablePolicies();
  }, [fetchApplicablePolicies]);

  const docsByCategory = useMemo(() => {
    const map = new Map<string, PolicyVersionItem>();
    applicableVersions.forEach((doc) => {
      map.set(doc.category, doc);
    });
    return map;
  }, [applicableVersions]);

  const publishedDocs = useMemo(
    () => applicableVersions.filter((d) => d.isPublished !== false && Boolean(d.versionId)),
    [applicableVersions]
  );

  const completedCount = useMemo(() => {
    return ORDERED_SECTIONS.reduce((acc, sec) => {
      const doc = docsByCategory.get(sec.key);
      if (!doc || doc.isPublished === false || !doc.versionId) return acc;
      if (doc.isAccepted || acceptedCheckboxMap[doc.versionId]) return acc + 1;
      return acc;
    }, 0);
  }, [docsByCategory, acceptedCheckboxMap]);

  const totalActionable = publishedDocs.length;
  const allPublishedAcknowledged =
    totalActionable > 0 &&
    publishedDocs.every((doc) =>
      Boolean(doc.isAccepted || (doc.versionId && acceptedCheckboxMap[doc.versionId]))
    );

  const canSubmit = allPublishedAcknowledged && finalDeclarationChecked && !submitting;

  const handleToggleCheckbox = (versionId: string, checked: boolean) => {
    setAcceptedCheckboxMap((prev) => ({
      ...prev,
      [versionId]: checked,
    }));
  };

  const handleToggleSourceImages = async (doc: PolicyVersionItem) => {
    const vid = doc.versionId;
    if (!vid) return;
    const nextOpen = !showImagesMap[vid];
    setShowImagesMap((prev) => ({ ...prev, [vid]: nextOpen }));

    const assets = doc.originalAssetReferences || [];
    if (nextOpen && assets.length > 0 && !signedUrlsMap[vid]) {
      try {
        setLoadingImagesMap((prev) => ({ ...prev, [vid]: true }));
        const resolved: Record<number, string> = {};
        await Promise.all(
          assets.map(async (asset, idx) => {
            try {
              const url = await policyService.getSignedAssetUrl(asset.endpointUrl);
              if (url) resolved[idx] = url;
            } catch {
              // ignore individual image failure
            }
          })
        );
        setSignedUrlsMap((prev) => ({ ...prev, [vid]: resolved }));
      } finally {
        setLoadingImagesMap((prev) => ({ ...prev, [vid]: false }));
      }
    }
  };

  const handleDownloadDocument = (doc: PolicyVersionItem) => {
    const effectiveDateStr = doc.effectiveDate
      ? new Date(doc.effectiveDate).toLocaleDateString('en-IN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      : 'Immediate';

    const lines = [
      doc.title || 'Hostel Document',
      `Hostel / Branch: ${hostelDisplayName}`,
      `Version: ${doc.versionLabel || `v${doc.versionNumber}`}`,
      `Effective Date: ${effectiveDateStr}`,
      doc.contentHash ? `Verification SHA-256: ${doc.contentHash}` : '',
      '------------------------------------------------------------',
      '',
      ...buildFormattedDownloadLines(doc.structuredContent, doc.rawText),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `${(doc.title || 'hostel-document').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${doc.versionLabel || 'v1'}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleAcceptSubmit = async () => {
    if (!canSubmit) {
      toast.error('Please review and check all required documents and the Final Declaration before continuing.');
      return;
    }

    const docsToSubmit = publishedDocs.filter(
      (doc) => doc.versionId && (!doc.isAccepted || acceptedCheckboxMap[doc.versionId])
    );

    if (docsToSubmit.length === 0) {
      toast.error('No valid published document versions found to record.');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);

      const payload = docsToSubmit.map((doc) => ({
        documentId: doc.documentId,
        versionId: doc.versionId as string,
        contentHash: doc.contentHash,
        acknowledged: true,
      }));

      const res = await policyService.acceptPolicies(payload, 'FIRST_LOGIN_GATE', true);

      if (res?.success && res?.data?.status?.allAccepted) {
        const verifiedStatus = {
          allAccepted: true,
          requiresAcceptance: false,
          notReadyBypass: Boolean(res.data.status.notReadyBypass),
          pendingCount: 0,
        };

        if (user?.id) {
          queryClient.setQueryData(['student-policy-status', user.id], verifiedStatus);
        }
        await queryClient.invalidateQueries({ queryKey: ['student-policy-status'] });
        updatePolicyStatus(verifiedStatus);

        toast.success('All required hostel documents accepted! Opening your Student Dashboard.');
        navigate('/student/dashboard', { replace: true });
      } else {
        const msg = res?.message || 'Some documents still require confirmation. Please review and try again.';
        setErrorMsg(msg);
        toast.error(msg);
        await fetchApplicablePolicies();
      }
    } catch (err: unknown) {
      console.error('Accept policies error:', err);
      const message = getErrorMessage(
        err,
        'Failed to persist your document acceptances. Please review any updated documents and retry.'
      );
      setErrorMsg(message);
      toast.error(message);
      // Reload latest document versions if a stale 409 conflict occurred
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        await fetchApplicablePolicies();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login?role=student', { replace: true });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#090B12] text-white flex flex-col items-center justify-center p-6 space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
          <FileCheck2 className="w-6 h-6 animate-pulse" />
        </div>
        <div className="text-center space-y-1">
          <p className="text-sm font-semibold text-white">Loading Hostel Documents...</p>
          <p className="text-xs text-zinc-400">Verifying required Rules &amp; Regulations, Policies, and Terms &amp; Conditions</p>
        </div>
        <Loader2 className="w-5 h-5 text-indigo-400 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090B12] text-white flex flex-col justify-between relative overflow-x-hidden">
      {/* Subtle ambient depth without distracting glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.12),transparent_65%)]"
      />

      {/* Dedicated Header — No Student Dashboard / Bottom Navigation */}
      <header className="relative z-10 border-b border-white/[0.08] bg-[#090B12]/90 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <HosteliqLogo size="sm" showText={false} />
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-white leading-none">
                Hostel<span className="text-indigo-400">IQ</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 truncate">Student Portal • Document Acceptance</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Badge
              variant="outline"
              className="hidden sm:inline-flex border-indigo-400/30 bg-indigo-500/10 text-indigo-200 text-[11px] px-2.5 py-0.5"
            >
              Student Verification
            </Badge>

            {user?.name && (
              <div className="hidden md:flex items-center gap-1.5 text-xs text-zinc-300 bg-white/[0.04] border border-white/[0.08] rounded-full px-3 py-1">
                <UserCheck className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                <span className="truncate max-w-[140px]">{user.name}</span>
              </div>
            )}

            <Badge
              variant="outline"
              className="border-white/[0.1] bg-white/[0.04] text-zinc-200 text-[11px] px-2.5 py-1 flex items-center gap-1.5 max-w-[160px]"
            >
              <Building2 className="w-3 h-3 text-indigo-300 shrink-0" />
              <span className="truncate">{hostelDisplayName}</span>
            </Badge>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="text-xs text-zinc-400 hover:text-white hover:bg-white/[0.06] h-8 px-2.5 gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="relative z-10 flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
        {/* Main Title Block */}
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center text-indigo-300 mx-auto">
            <FileCheck2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Before You Continue
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            Please carefully review your hostel&apos;s Terms &amp; Conditions, Policies and Rules &amp; Regulations before accessing your student dashboard.
          </p>
        </div>

        {/* Horizontal Progress Indicator Card */}
        <div className="rounded-2xl bg-[#111520] border border-white/[0.08] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-semibold text-white">Your acceptance progress</span>
            <span className="text-xs sm:text-sm font-bold text-indigo-300">
              {completedCount} of {totalActionable || 3} completed
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {ORDERED_SECTIONS.map((sec) => {
              const doc = docsByCategory.get(sec.key);
              const isPublished = Boolean(doc && doc.isPublished !== false && doc.versionId);
              const isCheckedOrAccepted = Boolean(
                isPublished &&
                  doc?.versionId &&
                  (doc.isAccepted || acceptedCheckboxMap[doc.versionId])
              );
              return (
                <div
                  key={sec.key}
                  className={`h-1.5 rounded-full transition-colors duration-200 ${
                    isCheckedOrAccepted
                      ? 'bg-indigo-400'
                      : isPublished
                      ? 'bg-white/15'
                      : 'bg-white/[0.07]'
                  }`}
                />
              );
            })}
          </div>

          <p className="text-[11px] text-zinc-400">
            Review each published document below and check every acknowledgement individually.
          </p>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchApplicablePolicies}
              className="text-xs h-8 px-3 border-rose-400/40 bg-transparent text-rose-100 hover:bg-rose-500/20 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Retry
            </Button>
          </div>
        )}

        {/* Three Separate Document Reading Sections (01 Rules -> 02 Policies -> 03 Terms) */}
        <div className="space-y-6">
          {ORDERED_SECTIONS.map((sectionCfg) => {
            const doc = docsByCategory.get(sectionCfg.key);
            const IconComponent = sectionCfg.icon;
            const isPublished = Boolean(doc && doc.isPublished !== false && doc.versionId);
            const versionId = doc?.versionId || '';
            const isAlreadyAccepted = Boolean(doc?.isAccepted);
            const isChecked = Boolean(versionId && acceptedCheckboxMap[versionId]);
            const isExpanded = Boolean(versionId && expandedDocs[versionId]);
            const assets = doc?.originalAssetReferences || [];
            const showImages = Boolean(versionId && showImagesMap[versionId]);
            const signedUrls = (versionId && signedUrlsMap[versionId]) || {};
            const loadingImages = Boolean(versionId && loadingImagesMap[versionId]);

            const effectiveDateStr = doc?.effectiveDate
              ? new Date(doc.effectiveDate).toLocaleDateString('en-IN', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })
              : 'Immediate';

            const updatedDateStr =
              doc?.updatedAt || doc?.publishedAt
                ? new Date(doc.updatedAt || doc.publishedAt || '').toLocaleDateString('en-IN', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })
                : null;

            return (
              <section key={sectionCfg.key} aria-labelledby={`heading-${sectionCfg.key}`} className="space-y-2.5">
                {/* Section Outer Header Row */}
                <div className="flex items-center justify-between gap-3 px-1">
                  <h2 id={`heading-${sectionCfg.key}`} className="text-sm sm:text-base font-semibold text-white">
                    {sectionCfg.orderLabel}. {sectionCfg.title}
                  </h2>

                  {!isPublished ? (
                    <Badge className="bg-zinc-800 text-zinc-300 border border-white/10 text-[11px] font-medium hover:bg-zinc-800">
                      {doc?.publicationStatus === 'REVIEW_REQUIRED' || doc?.publicationStatus === 'DRAFT'
                        ? 'Draft — Pending Hostel Publication'
                        : 'Not Yet Published'}
                    </Badge>
                  ) : isAlreadyAccepted ? (
                    <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium hover:bg-emerald-500/15">
                      Accepted
                    </Badge>
                  ) : (doc?.versionNumber || 1) > 1 ? (
                    <Badge className="bg-amber-500/15 text-amber-200 border border-amber-500/30 text-[11px] font-medium hover:bg-amber-500/15">
                      Updated Version • Required
                    </Badge>
                  ) : (
                    <Badge className="bg-rose-500/15 text-rose-200 border border-rose-500/30 text-[11px] font-medium hover:bg-rose-500/15">
                      Required
                    </Badge>
                  )}
                </div>

                {/* White Reading Document Surface (#FFFFFF, primary #171717, secondary #52525B) */}
                <div className="rounded-2xl bg-[#FFFFFF] text-[#171717] border border-zinc-200/90 shadow-xl overflow-hidden">
                  {/* White Document Header Bar */}
                  <div className="p-4 sm:p-6 border-b border-zinc-200 bg-zinc-50/70 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200/70 flex items-center justify-center text-indigo-600 shrink-0 mt-0.5">
                          <IconComponent className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base sm:text-lg font-bold text-[#171717] tracking-tight break-words">
                            {doc?.title || sectionCfg.title}
                          </h3>
                          <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                            {sectionCfg.summary}
                          </p>
                        </div>
                      </div>

                      {isPublished && doc && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-zinc-100 border border-zinc-200 font-mono text-[11px] font-semibold text-[#171717]">
                            {doc.versionLabel || `v${doc.versionNumber}`}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setViewingDoc(doc)}
                            className="h-7 px-2.5 text-xs gap-1 border-zinc-300 bg-white text-[#171717] hover:bg-zinc-100"
                          >
                            <Maximize2 className="w-3 h-3" />
                            View Full
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadDocument(doc)}
                            className="h-7 px-2.5 text-xs gap-1 border-zinc-300 bg-white text-[#171717] hover:bg-zinc-100"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </Button>
                        </div>
                      )}
                    </div>

                    {isPublished && doc && (
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#52525B] pt-2 border-t border-zinc-200/80">
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                          <span>{hostelDisplayName}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                          <span>
                            Effective: <strong className="text-[#171717] font-semibold">{effectiveDateStr}</strong>
                          </span>
                        </span>
                        {updatedDateStr && (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Last updated: {updatedDateStr}</span>
                          </span>
                        )}
                        {assets.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleToggleSourceImages(doc)}
                            className="inline-flex items-center gap-1.5 font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            {showImages ? 'Hide' : 'View'} Original Pages ({assets.length})
                            {showImages ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* White Document Content Surface */}
                  {isPublished && doc ? (
                    <div className="p-4 sm:p-6 space-y-5">
                      {/* Optional Lazy Signed Image Attachments */}
                      {showImages && assets.length > 0 && (
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                          <div className="flex items-center justify-between text-xs font-semibold text-[#171717]">
                            <span>Original Uploaded Document Attachment(s)</span>
                            {loadingImages && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {assets.map((asset, idx) => (
                              <div key={idx} className="rounded-lg border border-zinc-200 bg-white p-2 space-y-1.5">
                                <div className="text-[11px] text-[#52525B] flex justify-between">
                                  <span>Page {asset.pageNumber || idx + 1}</span>
                                  <span className="truncate max-w-[140px]">{asset.fileName}</span>
                                </div>
                                {signedUrls[idx] ? (
                                  <img
                                    src={signedUrls[idx]}
                                    alt={`${doc.title} page ${asset.pageNumber || idx + 1}`}
                                    className="w-full max-h-72 object-contain rounded border border-zinc-200 bg-zinc-50"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="h-36 flex items-center justify-center text-xs text-[#52525B]">
                                    {loadingImages ? 'Loading page image...' : 'Image preview unavailable'}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Canonical White-Paper Readable Content (No duplicate numbered/bullet items) */}
                      <div
                        className={`relative rounded-xl border border-zinc-200/80 bg-[#FFFFFF] p-4 sm:p-6 ${
                          isExpanded ? '' : 'max-h-[340px] overflow-y-auto'
                        }`}
                      >
                        <DocumentBlocksRenderer
                          structuredContent={doc.structuredContent}
                          rawText={doc.rawText}
                          theme="paper"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDocs((prev) => ({
                              ...prev,
                              [versionId]: !prev[versionId],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              Collapse Reading Pane
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              Expand Full Document
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setViewingDoc(doc)}
                          className="inline-flex items-center gap-1 text-[#52525B] hover:text-[#171717] hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open Document Reader
                        </button>
                      </div>

                      {/* Individual Document Acknowledgement Checkbox Placed After Document Content */}
                      <div
                        className={`p-3.5 sm:p-4 rounded-xl border transition-colors flex items-start gap-3 ${
                          isChecked || isAlreadyAccepted
                            ? 'bg-indigo-50/70 border-indigo-200'
                            : 'bg-zinc-50 border-zinc-200 hover:border-zinc-300'
                        }`}
                      >
                        <Checkbox
                          id={`check-${versionId}`}
                          checked={isChecked || isAlreadyAccepted}
                          disabled={isAlreadyAccepted || submitting}
                          onCheckedChange={(checked) => handleToggleCheckbox(versionId, Boolean(checked))}
                          className="mt-0.5 border-zinc-400 data-[state=checked]:bg-indigo-600 data-[state=checked]:border-indigo-600 data-[state=checked]:text-white"
                        />
                        <label
                          htmlFor={`check-${versionId}`}
                          className={`text-xs sm:text-sm font-medium leading-relaxed select-none ${
                            isAlreadyAccepted ? 'text-[#52525B]' : 'text-[#171717] cursor-pointer'
                          }`}
                        >
                          {sectionCfg.checkboxLabel}{' '}
                          <span className="text-xs font-mono text-[#52525B]">
                            ({doc.versionLabel || `v${doc.versionNumber}`})
                          </span>
                        </label>
                      </div>
                    </div>
                  ) : (
                    /* Honest Non-Configured / Draft State — Never Falsely Marked Accepted */
                    <div className="p-5 sm:p-6 bg-zinc-50/60 text-xs sm:text-sm text-[#52525B] flex items-start gap-3">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-semibold text-[#171717]">
                          Document Not Yet Published by Hostel Management
                        </p>
                        <p className="leading-relaxed">
                          Your hostel administration is still preparing the official {sectionCfg.title} document. You do not need to check this section right now; once published, you will be asked to review and accept it on your next sign-in.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {/* Final Declaration & Submit CTA */}
        <section
          aria-labelledby="final-declaration-heading"
          className="rounded-2xl bg-[#111520] border border-white/[0.1] p-5 sm:p-6 space-y-5"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="final-declaration-heading" className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-indigo-300" />
                Final Declaration
              </h2>
              {allPublishedAcknowledged && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  All required documents reviewed
                </span>
              )}
            </div>

            <div
              className={`p-4 rounded-xl border transition-colors flex items-start gap-3 ${
                finalDeclarationChecked
                  ? 'bg-indigo-500/15 border-indigo-400/50'
                  : 'bg-white/[0.03] border-white/[0.08] hover:border-white/20'
              }`}
            >
              <Checkbox
                id="final-declaration-checkbox"
                checked={finalDeclarationChecked}
                disabled={submitting}
                onCheckedChange={(checked) => setFinalDeclarationChecked(Boolean(checked))}
                className="mt-0.5 border-zinc-400 data-[state=checked]:bg-indigo-500 data-[state=checked]:border-indigo-500 data-[state=checked]:text-white"
              />
              <label
                htmlFor="final-declaration-checkbox"
                className="text-xs sm:text-sm text-zinc-200 leading-relaxed cursor-pointer select-none"
              >
                I confirm that I have reviewed the current Rules &amp; Regulations, Policies and Terms &amp; Conditions provided by my hostel and agree to comply with their applicable requirements.
              </label>
            </div>
          </div>

          <div className="space-y-2.5">
            <Button
              type="button"
              disabled={!canSubmit}
              onClick={handleAcceptSubmit}
              className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm shadow-lg shadow-indigo-950/50 disabled:opacity-45 disabled:pointer-events-none transition-all flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Recording Acceptance...
                </>
              ) : (
                <>
                  <span>Accept All &amp; Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>

            <p className="text-center text-[11px] text-zinc-400">
              {canSubmit
                ? 'Ready to verify your acceptance and open your Student Dashboard.'
                : 'Complete all document acknowledgements above and check the Final Declaration to continue.'}
            </p>
          </div>
        </section>
      </main>

      {/* Clean Verification Footer */}
      <footer className="relative z-10 border-t border-white/[0.08] py-4 px-4 text-center text-xs text-zinc-500">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-indigo-400" />
          Secure student onboarding • Hosteliq Resident Verification
        </span>
      </footer>

      {/* Expandable Full-Screen White-Paper Modal Reader */}
      <PolicyDocumentViewer
        isOpen={Boolean(viewingDoc)}
        onClose={() => setViewingDoc(null)}
        document={viewingDoc}
        hostelName={hostelDisplayName}
      />
    </div>
  );
}
