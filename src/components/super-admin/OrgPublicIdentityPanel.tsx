import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Globe,
  ImageIcon,
  Loader2,
  QrCode,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { HostelBrandLogo } from '@/components/common/HostelBrandLogo';
import { QrCodeCard } from '@/components/common/QrCodeCard';
import { HostelIdentityView } from '@/components/hostel-identity/HostelIdentityView';
import { HostelSlugField } from '@/components/super-admin/HostelSlugField';
import {
  PUBLIC_PROFILE_STATUS_META,
  publicIdentityService,
  type CombinedHostelIdentityPayload,
  type SlugAvailabilityStatus,
} from '@/services/api/publicIdentity.service';
import { formatDateDMY } from '@/utils/dateUtils';

export interface OrgPublicIdentityPanelProps {
  organizationId: string;
  onUpdated?: () => void;
}

export function OrgPublicIdentityPanel({
  organizationId,
  onUpdated,
}: OrgPublicIdentityPanelProps) {
  const [data, setData] = useState<CombinedHostelIdentityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyStatus, setBusyStatus] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [slugDialogOpen, setSlugDialogOpen] = useState(false);
  const [newSlug, setNewSlug] = useState('');
  const [slugStatus, setSlugStatus] = useState<SlugAvailabilityStatus | 'CHECKING'>('AVAILABLE');
  const [savingSlug, setSavingSlug] = useState(false);

  const loadIdentity = useCallback(async () => {
    try {
      setLoading(true);
      const res = await publicIdentityService.getSuperAdminIdentity(organizationId);
      setData(res);
      setNewSlug(res.slug);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void loadIdentity();
  }, [loadIdentity]);

  const handleCopyUrl = async () => {
    if (!data?.canonicalUrl) return;
    try {
      await navigator.clipboard.writeText(data.canonicalUrl);
      toast.success('Public URL copied to clipboard');
    } catch {
      toast.error('Failed to copy URL');
    }
  };

  const handleTogglePublication = async (target: 'PUBLISHED' | 'UNPUBLISHED') => {
    if (!data) return;
    try {
      setBusyStatus(true);
      const res = await publicIdentityService.setSuperAdminPublicationStatus(organizationId, target);
      setData(res.data);
      toast.success(res.message);
      onUpdated?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not update publication status';
      toast.error(msg);
    } finally {
      setBusyStatus(false);
    }
  };

  const handleApprovePending = async () => {
    if (!data) return;
    try {
      setBusyStatus(true);
      const res = await publicIdentityService.approvePendingChanges(organizationId);
      setData(res.data);
      toast.success(res.message);
      onUpdated?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not approve pending edits';
      toast.error(msg);
    } finally {
      setBusyStatus(false);
    }
  };

  const handleDiscardPending = async () => {
    if (!data) return;
    try {
      setBusyStatus(true);
      const res = await publicIdentityService.discardPendingChanges(organizationId);
      setData(res.data);
      toast.success(res.message);
      onUpdated?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not discard pending edits';
      toast.error(msg);
    } finally {
      setBusyStatus(false);
    }
  };

  const handleChangeSlug = async () => {
    if (!data || !newSlug.trim() || slugStatus !== 'AVAILABLE') return;
    try {
      setSavingSlug(true);
      const res = await publicIdentityService.changeOrganizationSlug(organizationId, newSlug.trim());
      toast.success(res.message);
      setSlugDialogOpen(false);
      await loadIdentity();
      onUpdated?.();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Failed to update slug';
      toast.error(msg);
    } finally {
      setSavingSlug(false);
    }
  };

  if (loading) {
    return (
      <Card className="border-border/60">
        <CardContent className="p-6 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading public hostel identity...</span>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const statusMeta = PUBLIC_PROFILE_STATUS_META[data.publicProfileStatus];
  const isPublished = data.publicProfileStatus === 'PUBLISHED';

  return (
    <>
      <Card className="border-primary/30 bg-card/90">
        <CardHeader className="pb-4 border-b border-border/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <HostelBrandLogo logo={data.publicPreview.logo} name={data.name} size="md" />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base font-bold flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-purple-300 shrink-0" />
                    Public Hostel Identity Page
                  </CardTitle>
                  <Badge variant="outline" className={`text-[11px] font-semibold ${statusMeta.badgeClass}`}>
                    {statusMeta.label}
                  </Badge>
                  {data.hasPendingChanges && (
                    <Badge variant="outline" className="text-[11px] font-semibold bg-amber-500/15 text-amber-300 border-amber-500/35">
                      Pending Changes
                    </Badge>
                  )}
                </div>
                <CardDescription className="text-xs font-mono text-purple-300 break-all">
                  {data.canonicalUrl}
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setPreviewOpen(true)} className="gap-1.5 text-xs">
                <Eye className="w-3.5 h-3.5" />
                Preview
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={handleCopyUrl} className="gap-1.5 text-xs">
                <Copy className="w-3.5 h-3.5" />
                Copy URL
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setQrOpen(true)} className="gap-1.5 text-xs">
                <QrCode className="w-3.5 h-3.5" />
                QR Code
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setNewSlug(data.slug);
                  setSlugDialogOpen(true);
                }}
                className="gap-1.5 text-xs"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Change Slug
              </Button>
              {isPublished ? (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busyStatus}
                  onClick={() => void handleTogglePublication('UNPUBLISHED')}
                  className="gap-1.5 text-xs"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Unpublish
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={busyStatus || !data.completion.isReady}
                  onClick={() => void handleTogglePublication('PUBLISHED')}
                  className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Publish
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {data.hasPendingChanges && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-amber-200">
                  Owner submitted pending edits awaiting review
                </p>
                <p className="text-amber-100/80">
                  Public visitors continue seeing the last approved version until you approve these changes. Click Preview to inspect the draft.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  disabled={busyStatus || !data.completion.isReady}
                  onClick={() => void handleApprovePending()}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                >
                  Approve Changes
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyStatus}
                  onClick={() => void handleDiscardPending()}
                  className="text-xs border-amber-400/40 text-amber-100 hover:bg-amber-500/20"
                >
                  Discard Pending
                </Button>
              </div>
            </div>
          )}

          {/* Completion progress */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">
                Profile Completion ({data.completion.completedCount}/{data.completion.totalRequired} required)
              </span>
              <span className="font-bold text-purple-300 tabular-nums">{data.completion.percentage}%</span>
            </div>
            <Progress
              value={data.completion.percentage}
              aria-label="Hostel identity profile completion"
              className="h-2 bg-secondary"
              indicatorClassName={data.completion.isReady ? 'bg-emerald-400' : 'bg-primary'}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-secondary/35 border border-border/60 p-3 space-y-1">
              <span className="text-muted-foreground block">Canonical Slug &amp; Aliases</span>
              <p className="font-mono font-semibold text-foreground">/{data.slug}</p>
              {data.slugAliases.length > 0 ? (
                <p className="text-[11px] text-muted-foreground break-all">
                  Redirects: {data.slugAliases.map((a) => `/${a}`).join(', ')}
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground">No previous slug aliases</p>
              )}
            </div>

            <div className="rounded-xl bg-secondary/35 border border-border/60 p-3 space-y-1">
              <span className="text-muted-foreground block">Assets &amp; Content</span>
              <p className="text-foreground font-medium flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-purple-300" />
                {data.editableFields.coverImage ? 'Cover uploaded' : 'No cover'} ·{' '}
                {data.editableFields.galleryImages.length} gallery photos
              </p>
              <p className="text-[11px] text-muted-foreground">
                {data.editableFields.amenities.length} facilities · Updated{' '}
                {data.publicProfileUpdatedAt ? formatDateDMY(data.publicProfileUpdatedAt, '—') : '—'}
              </p>
            </div>

            <div className="rounded-xl bg-secondary/35 border border-border/60 p-3 space-y-1">
              <span className="text-muted-foreground block">Missing Required Items</span>
              {data.completion.missingRequired.length === 0 ? (
                <p className="text-emerald-400 font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  All required details completed
                </p>
              ) : (
                <p className="text-amber-300 font-medium inline-flex items-start gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{data.completion.missingRequired.map((m) => m.label).join(', ')}</span>
                </p>
              )}
            </div>
          </div>

          {isPublished && (
            <div className="flex items-center justify-between gap-2 text-xs pt-1">
              <span className="text-muted-foreground">
                Live publicly since{' '}
                {data.publicProfilePublishedAt ? formatDateDMY(data.publicProfilePublishedAt, '—') : 'recently'}
              </span>
              <a
                href={`/${data.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-purple-300 hover:underline font-medium"
              >
                <span>Open live page</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Full Live Template Preview Modal */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto p-0 border-border">
          <DialogHeader className="sr-only">
            <DialogTitle>Preview {data.name}</DialogTitle>
            <DialogDescription>Preview of the editorial hostel identity page</DialogDescription>
          </DialogHeader>
          <HostelIdentityView
            identity={data.publicPreview}
            isPreview={!isPublished || Boolean(data.hasPendingChanges)}
            previewBannerText={
              data.hasPendingChanges
                ? 'Draft Preview — Showing Owner pending edits awaiting Super Admin approval.'
                : isPublished
                  ? 'Live Published Page Preview'
                  : 'Super Admin Preview — Not publicly visible until published.'
            }
          />
        </DialogContent>
      </Dialog>

      {/* QR Code Modal */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Public Hostel QR Code</DialogTitle>
            <DialogDescription>
              Share this QR code on admission notices, brochures, or reception desks.
            </DialogDescription>
          </DialogHeader>
          <QrCodeCard url={data.canonicalUrl} hostelName={data.name} slug={data.slug} />
        </DialogContent>
      </Dialog>

      {/* Authorized Slug Change Modal */}
      <Dialog open={slugDialogOpen} onOpenChange={setSlugDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Change Hostel Public Slug</DialogTitle>
            <DialogDescription>
              The previous URL <span className="font-mono">/{data.slug}</span> will be preserved as a redirect alias so shared links and QR codes keep working.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <HostelSlugField
              id="change-slug-input"
              value={newSlug}
              hostelName={data.name}
              city={data.onboardingSnapshot.city}
              excludeOrgId={organizationId}
              onChange={setNewSlug}
              onStatusChange={setSlugStatus}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSlugDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={savingSlug || newSlug.trim() === data.slug || slugStatus !== 'AVAILABLE'}
                onClick={() => void handleChangeSlug()}
                className="bg-primary hover:bg-primary/90"
              >
                {savingSlug ? 'Saving...' : 'Update Public URL'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
