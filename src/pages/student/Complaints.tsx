import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { useStudentProfile } from '@/hooks/useStudentProfile';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'react-toastify';
import {
  Send,
  AlertCircle,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  ImagePlus,
  Video,
  X,
  Trash2,
  Eye,
  Loader2,
  Megaphone,
  Users,
  Hand,
  MapPin,
  CheckCircle2,
  Link2,
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/utils/errorHandling';
import { useDebounce } from '@/hooks/useDebounce';
import { useCommunityIssuesSocket } from '@/hooks/useCommunityIssuesSocket';
import {
  COMPLAINT_MEDIA_LIMITS,
  formatBytes,
  prepareComplaintMediaFile,
  type CompressedMediaResult,
} from '@/utils/mediaCompression';
import {
  AFFECTED_SCOPE_OPTIONS,
  COMPLAINT_CATEGORY_OPTIONS,
  communityIssuesService,
  getCategoryLabel,
  getStatusBadgeClasses,
  getStatusLabel,
  type AffectedScope,
  type CommunityIssue,
  type ComplaintCategory,
} from '@/services/api/communityIssues.service';
import { CommunityIssuesModal } from '@/components/student/CommunityIssuesModal';

interface ComplaintAttachmentMeta {
  mediaId: string;
  fileName: string;
  mimeType: string;
  fileType: 'image' | 'video';
  size: number;
  uploadedAt?: string;
}

interface ComplaintItem {
  _id: string;
  title: string;
  description: string;
  category?: ComplaintCategory;
  status: string;
  adminReply?: string;
  latestAdminUpdate?: string | null;
  visibility?: 'individual' | 'community';
  publicationStatus?: string;
  affectedScope?: AffectedScope;
  affectedLocation?: string;
  affectedFloor?: string;
  canonicalComplaintId?: string | null;
  confirmationCount?: number;
  attachments?: ComplaintAttachmentMeta[];
  mediaCleanedAt?: string | null;
  mediaPurgedCount?: number;
  createdAt: string;
}

interface SelectedMediaItem extends CompressedMediaResult {
  id: string;
  previewUrl: string;
}

interface ComplaintsResponse {
  success: boolean;
  data: ComplaintItem[];
  total: number;
  page: number;
  totalPages: number;
  limit: number;
  hasNextPage?: boolean;
  hasPrevPage?: boolean;
}

const PAGE_LIMIT = 15;

export default function Complaints() {
  const { user, profile, loading, isAdmin } = useAuth();
  const { data: studentProfile } = useStudentProfile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ComplaintCategory>('maintenance');
  const [affectedScope, setAffectedScope] = useState<AffectedScope>('room');
  const [affectedFloor, setAffectedFloor] = useState('');
  const [affectedLocation, setAffectedLocation] = useState('');
  const [displayReporterName, setDisplayReporterName] = useState(false);

  const [selectedMedia, setSelectedMedia] = useState<SelectedMediaItem[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<CommunityIssue[]>([]);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [showBoardModal, setShowBoardModal] = useState(false);
  const [boardIssueId, setBoardIssueId] = useState<string | null>(null);

  const [previewMedia, setPreviewMedia] = useState<{ url: string; fileName: string; fileType: 'image' | 'video' } | null>(null);
  const [loadingAttachmentId, setLoadingAttachmentId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 300);
  const [page, setPage] = useState(1);

  const studentHostel = studentProfile?.hostel ?? profile?.hostel ?? null;
  const scopeKey = `${user?.id || 'anon'}:${user?.organizationId || 'none'}`;

  useCommunityIssuesSocket(studentHostel, Boolean(user && !isAdmin));

  useEffect(() => {
    return () => {
      selectedMedia.forEach((m) => URL.revokeObjectURL(m.previewUrl));
    };
  }, [selectedMedia]);

  useEffect(() => {
    if (!loading && !user) navigate('/login');
    if (!loading && isAdmin) navigate('/admin/dashboard');
  }, [user, loading, isAdmin, navigate]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, debouncedSearch]);

  const {
    data: complaintsPayload,
    isLoading: isFetchingComplaints,
    isFetching: isRefetching,
    isError,
    error: fetchError,
    refetch,
  } = useQuery<ComplaintsResponse>({
    queryKey: ['student-complaints', scopeKey, page, statusFilter, debouncedSearch],
    queryFn: async ({ signal }) => {
      const params: Record<string, string | number> = { page, limit: PAGE_LIMIT };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
      const res = await api.get('/complaints', { params, signal });
      return res.data;
    },
    enabled: Boolean(user && !isAdmin),
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });

  const resetForm = () => {
    selectedMedia.forEach((m) => URL.revokeObjectURL(m.previewUrl));
    setSelectedMedia([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setTitle('');
    setDescription('');
    setCategory('maintenance');
    setAffectedScope('room');
    setAffectedFloor('');
    setAffectedLocation('');
    setDisplayReporterName(false);
    setDuplicateMatches([]);
    setShowDuplicateModal(false);
  };

  const submitMutation = useMutation({
    mutationFn: async (payload: {
      title: string;
      description: string;
      category: ComplaintCategory;
      affectedScope: AffectedScope;
      affectedFloor: string;
      affectedLocation: string;
      displayReporterName: boolean;
      forceSeparate: boolean;
      hostel: string | null;
      media: SelectedMediaItem[];
    }) => {
      if (payload.media.length > 0) {
        const formData = new FormData();
        formData.append('title', payload.title);
        formData.append('description', payload.description);
        formData.append('category', payload.category);
        formData.append('affectedScope', payload.affectedScope);
        if (payload.affectedFloor) formData.append('affectedFloor', payload.affectedFloor);
        if (payload.affectedLocation) formData.append('affectedLocation', payload.affectedLocation);
        formData.append('displayReporterName', String(payload.displayReporterName));
        formData.append('forceSeparate', String(payload.forceSeparate));
        if (payload.hostel) formData.append('hostel', payload.hostel);
        payload.media.forEach((item) => {
          formData.append('media', item.file, item.file.name);
        });
        const res = await api.post('/complaints', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        return res.data;
      }
      const res = await api.post('/complaints', {
        title: payload.title,
        description: payload.description,
        category: payload.category,
        affectedScope: payload.affectedScope,
        affectedFloor: payload.affectedFloor,
        affectedLocation: payload.affectedLocation,
        displayReporterName: payload.displayReporterName,
        forceSeparate: payload.forceSeparate,
        hostel: payload.hostel,
      });
      return res.data;
    },
    onSuccess: async (resData) => {
      if (resData?.mediaWarning) {
        toast.warning(resData.mediaWarning);
      } else {
        toast.success('Complaint submitted successfully!');
      }
      resetForm();
      setPage(1);
      await queryClient.invalidateQueries({ queryKey: ['student-complaints', scopeKey] });
    },
    onError: (err: unknown) => {
      const maybeResp = (err as { response?: { status?: number; data?: { code?: string; matches?: CommunityIssue[] } } })?.response;
      if (maybeResp?.status === 409 && maybeResp.data?.code === 'POTENTIAL_DUPLICATE_FOUND' && Array.isArray(maybeResp.data.matches)) {
        setDuplicateMatches(maybeResp.data.matches);
        setShowDuplicateModal(true);
        return;
      }
      toast.error(getErrorMessage(err, 'Failed to submit complaint'));
    },
  });

  const confirmExistingMutation = useMutation({
    mutationFn: (issueId: string) => communityIssuesService.confirm(issueId, studentHostel),
    onSuccess: async (res) => {
      toast.success(
        res.alreadyConfirmed
          ? 'You have already confirmed this issue.'
          : 'Confirmed! We linked your support to the existing hostel issue instead of creating a duplicate.'
      );
      resetForm();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['community-issues-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['community-issues'] }),
        queryClient.invalidateQueries({ queryKey: ['student-complaints', scopeKey] }),
      ]);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not confirm this issue.')),
  });

  const handleSelectMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files || []);
    if (incoming.length === 0) return;

    const remainingSlots = COMPLAINT_MEDIA_LIMITS.maxFiles - selectedMedia.length;
    if (remainingSlots <= 0) {
      toast.error(`You can attach up to ${COMPLAINT_MEDIA_LIMITS.maxFiles} files per complaint.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    let currentVideos = selectedMedia.filter((m) => m.fileType === 'video').length;
    const toProcess = incoming.slice(0, remainingSlots);
    setIsCompressing(true);
    const added: SelectedMediaItem[] = [];

    try {
      for (const file of toProcess) {
        try {
          const isVideo = file.type.toLowerCase().startsWith('video/');
          if (isVideo && currentVideos >= COMPLAINT_MEDIA_LIMITS.maxVideos) {
            toast.error('Only 1 short video is allowed per complaint.');
            continue;
          }
          const prepared = await prepareComplaintMediaFile(file);
          if (prepared.fileType === 'video') currentVideos += 1;
          added.push({
            ...prepared,
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            previewUrl: URL.createObjectURL(prepared.file),
          });
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Could not process media file.');
        }
      }
      if (added.length > 0) {
        setSelectedMedia((prev) => [...prev, ...added]);
      }
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveMedia = (id: string) => {
    setSelectedMedia((prev) => {
      const target = prev.find((m) => m.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((m) => m.id !== id);
    });
  };

  const handleOpenAttachment = async (complaintId: string, att: ComplaintAttachmentMeta) => {
    setLoadingAttachmentId(att.mediaId);
    try {
      const res = await api.get(`/complaints/${complaintId}/attachments/${att.mediaId}`);
      if (res.data?.success && res.data?.data?.url) {
        setPreviewMedia({
          url: res.data.data.url,
          fileName: att.fileName,
          fileType: att.fileType,
        });
      } else {
        toast.error('Unable to open attachment right now.');
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Attachment unavailable.'));
    } finally {
      setLoadingAttachmentId(null);
    }
  };

  const dispatchSubmission = (forceSeparate: boolean) => {
    submitMutation.mutate({
      title: title.trim(),
      description: description.trim(),
      category,
      affectedScope,
      affectedFloor: affectedFloor.trim(),
      affectedLocation: affectedLocation.trim(),
      displayReporterName,
      forceSeparate,
      hostel: studentHostel,
      media: selectedMedia,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error('Please fill in all fields');
      return;
    }

    // Backend duplicate detection before creating a potentially common issue
    setIsCheckingDuplicates(true);
    try {
      const dupResult = await communityIssuesService.checkDuplicates({
        title: title.trim(),
        description: description.trim(),
        category,
        affectedScope,
        affectedFloor: affectedFloor.trim(),
        affectedLocation: affectedLocation.trim(),
        hostel: studentHostel,
      });

      if (dupResult.matches && dupResult.matches.length > 0) {
        setDuplicateMatches(dupResult.matches);
        setShowDuplicateModal(true);
        return;
      }
    } catch {
      // Non-fatal: backend POST /complaints also runs duplicate guard
    } finally {
      setIsCheckingDuplicates(false);
    }

    dispatchSubmission(false);
  };

  if (loading) {
    return (
      <DashboardLayout title="Complaints" isAdmin={false}>
        <div className="py-8"><InlineSkeletonList rows={5} /></div>
      </DashboardLayout>
    );
  }

  const complaints = complaintsPayload?.data || [];
  const total = complaintsPayload?.total || 0;
  const totalPages = complaintsPayload?.totalPages || 0;

  return (
    <DashboardLayout title="Complaints" isAdmin={false}>
      <div className="space-y-6 animate-fade-in">
        {/* Community Board Banner */}
        <Card className="bg-card border-primary/25 shadow-sm">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                <Megaphone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground">Check Hostel Community Issues First</p>
                <p className="text-xs text-muted-foreground">
                  Already reported issues like water, Wi-Fi, or electricity outages appear on the community board so you can confirm them without duplicates.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setBoardIssueId(null);
                setShowBoardModal(true);
              }}
              className="shrink-0 text-xs gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Browse Hostel Issues
            </Button>
          </CardContent>
        </Card>

        {/* Submit Form */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-warning" />
              Submit a Complaint
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="complaint-category" className="text-foreground">Category</Label>
                  <Select value={category} onValueChange={(v) => setCategory(v as ComplaintCategory)}>
                    <SelectTrigger id="complaint-category" className="bg-secondary border-border">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {COMPLAINT_CATEGORY_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="complaint-scope" className="text-foreground">Who Is Affected?</Label>
                  <Select value={affectedScope} onValueChange={(v) => setAffectedScope(v as AffectedScope)}>
                    <SelectTrigger id="complaint-scope" className="bg-secondary border-border">
                      <SelectValue placeholder="Select scope" />
                    </SelectTrigger>
                    <SelectContent>
                      {AFFECTED_SCOPE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {affectedScope !== 'room' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="complaint-floor" className="text-foreground">Floor <span className="text-muted-foreground font-normal">(Optional)</span></Label>
                    <Input
                      id="complaint-floor"
                      placeholder="e.g., Floor 2, Ground Floor"
                      value={affectedFloor}
                      onChange={(e) => setAffectedFloor(e.target.value)}
                      className="bg-secondary border-border focus:border-primary"
                      maxLength={40}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="complaint-location" className="text-foreground">Affected Location / Facility <span className="text-muted-foreground font-normal">(Optional)</span></Label>
                    <Input
                      id="complaint-location"
                      placeholder="e.g., Block A Washroom, Mess Hall, Lift"
                      value={affectedLocation}
                      onChange={(e) => setAffectedLocation(e.target.value)}
                      className="bg-secondary border-border focus:border-primary"
                      maxLength={120}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="title" className="text-foreground">Title</Label>
                <Input
                  id="title"
                  placeholder="Brief title for your complaint"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="bg-secondary border-border focus:border-primary"
                  maxLength={100}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description" className="text-foreground">Description</Label>
                <Textarea
                  id="description"
                  placeholder="Describe your complaint in detail..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="bg-secondary border-border focus:border-primary min-h-[110px]"
                  maxLength={1000}
                  required
                />
              </div>

              {/* Opt-in Display Name Privacy Consent */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-secondary/40 border border-border/60">
                <Checkbox
                  id="display-reporter-name"
                  checked={displayReporterName}
                  onCheckedChange={(checked) => setDisplayReporterName(Boolean(checked))}
                  className="mt-0.5"
                />
                <div className="space-y-0.5">
                  <Label htmlFor="display-reporter-name" className="text-xs font-medium text-foreground cursor-pointer">
                    Show my first name if published to the Hostel Community Issues Board
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Leave unchecked to stay anonymous as &ldquo;Resident&rdquo;. Your phone, email, room number, and attachments are never shown publicly.
                  </p>
                </div>
              </div>

              {/* Optional Image / Video Upload (Auto-compressed + Auto-deleted on resolve) */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="complaint-media" className="text-foreground text-sm">
                    Photos or Short Video <span className="text-muted-foreground font-normal">(Optional)</span>
                  </Label>
                  <span className="text-[11px] text-muted-foreground">
                    Max 4 files · 1 video (≤30s, ≤15 MB)
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  id="complaint-media"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                  multiple
                  onChange={handleSelectMedia}
                  className="sr-only"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isCompressing || selectedMedia.length >= COMPLAINT_MEDIA_LIMITS.maxFiles}
                    onClick={() => fileInputRef.current?.click()}
                    className="gap-1.5 text-xs"
                  >
                    {isCompressing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Optimizing...
                      </>
                    ) : (
                      <>
                        <ImagePlus className="w-3.5 h-3.5" />
                        Add Photo / Video
                      </>
                    )}
                  </Button>
                  <span className="text-[11px] text-muted-foreground">
                    Private to you &amp; staff · Auto-deleted once resolved.
                  </span>
                </div>

                {selectedMedia.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    {selectedMedia.map((item) => (
                      <div
                        key={item.id}
                        className="relative group rounded-xl overflow-hidden border border-border bg-secondary"
                      >
                        {item.fileType === 'image' ? (
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="w-full h-24 object-cover"
                          />
                        ) : (
                          <div className="w-full h-24 flex flex-col items-center justify-center gap-1 bg-background/60 text-muted-foreground px-2">
                            <Video className="w-6 h-6 text-primary" />
                            <span className="text-[10px] truncate max-w-full">{item.file.name}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveMedia(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-destructive transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <div className="px-2 py-1 text-[10px] text-muted-foreground flex items-center justify-between gap-1 border-t border-border/50">
                          <span className="truncate">{item.fileType === 'video' ? 'Video' : 'Image'}</span>
                          <span className="shrink-0 tabular-nums">
                            {item.compressedSize < item.originalSize
                              ? `${formatBytes(item.originalSize)} → ${formatBytes(item.compressedSize)}`
                              : formatBytes(item.compressedSize)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <Button
                type="submit"
                disabled={submitMutation.isPending || isCompressing || isCheckingDuplicates}
                className="w-full sm:w-auto"
              >
                {isCheckingDuplicates ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Checking existing issues...
                  </>
                ) : submitMutation.isPending ? (
                  'Submitting...'
                ) : (
                  <>
                    Submit Complaint
                    <Send className="w-4 h-4 ml-2" />
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Complaints History */}
        <Card className="bg-card border-border">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-foreground">
                Your Complaints {total > 0 ? <span className="text-xs font-normal text-muted-foreground">({total})</span> : null}
              </CardTitle>
              {isRefetching && !isFetchingComplaints && (
                <span className="text-[11px] text-muted-foreground">Refreshing...</span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'open', 'acknowledged', 'in_progress', 'resolved', 'reopened', 'rejected'] as const).map((s) => (
                  <Button
                    key={s}
                    type="button"
                    size="sm"
                    variant={statusFilter === s ? 'default' : 'outline'}
                    onClick={() => setStatusFilter(s)}
                    className="h-7 px-2.5 text-xs capitalize"
                  >
                    {s === 'all' ? 'All' : s === 'open' ? 'Open' : getStatusLabel(s)}
                  </Button>
                ))}
              </div>
              <div className="relative sm:w-56">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search complaints..."
                  className="pl-8 h-8 text-xs bg-secondary border-border"
                />
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {isFetchingComplaints && !complaintsPayload ? (
              <InlineSkeletonList rows={4} />
            ) : isError ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs text-destructive">{getErrorMessage(fetchError, 'Failed to load complaints.')}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5 text-xs">
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </Button>
              </div>
            ) : complaints.length > 0 ? (
              <div className="space-y-4">
                {complaints.map((complaint) => (
                  <div key={complaint._id} className="p-4 rounded-xl bg-secondary space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {complaint.category && (
                            <Badge variant="outline" className="text-[10px]">
                              {getCategoryLabel(complaint.category)}
                            </Badge>
                          )}
                          {complaint.visibility === 'community' && complaint.publicationStatus === 'published' && (
                            <button
                              type="button"
                              onClick={() => {
                                setBoardIssueId(complaint._id);
                                setShowBoardModal(true);
                              }}
                              className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30 hover:bg-primary/25 transition-colors"
                            >
                              <Megaphone className="w-3 h-3" />
                              Community Board ({complaint.confirmationCount || 1})
                            </button>
                          )}
                          {complaint.canonicalComplaintId && (
                            <button
                              type="button"
                              onClick={() => {
                                setBoardIssueId(complaint.canonicalComplaintId || null);
                                setShowBoardModal(true);
                              }}
                              className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/30 hover:bg-sky-500/25 transition-colors"
                            >
                              <Link2 className="w-3 h-3" />
                              Grouped with Community Issue
                            </button>
                          )}
                        </div>
                        <h4 className="text-foreground font-medium">{complaint.title}</h4>
                      </div>
                      <Badge variant="outline" className={cn('text-xs shrink-0', getStatusBadgeClasses(complaint.status))}>
                        {getStatusLabel(complaint.status)}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{complaint.description}</p>
                    {Array.isArray(complaint.attachments) && complaint.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {complaint.attachments.map((att) => (
                          <Button
                            key={att.mediaId}
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={loadingAttachmentId === att.mediaId}
                            onClick={() => handleOpenAttachment(complaint._id, att)}
                            className="h-7 px-2.5 text-[11px] gap-1.5"
                          >
                            {loadingAttachmentId === att.mediaId ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : att.fileType === 'video' ? (
                              <Video className="w-3 h-3 text-primary" />
                            ) : (
                              <Eye className="w-3 h-3 text-primary" />
                            )}
                            <span className="max-w-[140px] truncate">{att.fileName}</span>
                            <span className="text-muted-foreground">({formatBytes(att.size)})</span>
                          </Button>
                        ))}
                      </div>
                    )}
                    {complaint.mediaCleanedAt && (!complaint.attachments || complaint.attachments.length === 0) && (
                      <p className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground bg-background/50 border border-border/50 rounded-full px-2.5 py-0.5">
                        <Trash2 className="w-3 h-3" />
                        Attached media automatically deleted upon resolution
                      </p>
                    )}
                    {(complaint.latestAdminUpdate || complaint.adminReply) && (
                      <div className="p-2.5 rounded-lg bg-background/60 border border-border/60 text-xs text-foreground/90 flex items-start gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-primary">Admin Update: </span>
                          {complaint.latestAdminUpdate || complaint.adminReply}
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Submitted on {format(new Date(complaint.createdAt), 'MMM d, yyyy')}
                    </p>
                  </div>
                ))}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 border-t border-border/50 text-xs">
                    <span className="text-muted-foreground">
                      Page {page} of {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="h-7 px-2.5 text-xs gap-1"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Prev
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => p + 1)}
                        className="h-7 px-2.5 text-xs gap-1"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-center text-muted-foreground py-8 text-sm">
                No complaints submitted yet
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Duplicate Detection Dialog */}
      <Dialog open={showDuplicateModal} onOpenChange={setShowDuplicateModal}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[88dvh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
              Similar Hostel Issue Already Reported
            </DialogTitle>
            <DialogDescription className="text-xs">
              We found active shared issue(s) matching your complaint. Confirm an existing issue to track updates faster without creating a duplicate, or submit separately if yours is different.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {duplicateMatches.map((match) => (
              <div key={match._id} className="p-3.5 rounded-xl bg-secondary/40 border border-border space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {getCategoryLabel(match.category)}
                      </Badge>
                      <Badge variant="outline" className={cn('text-[10px]', getStatusBadgeClasses(match.status))}>
                        {match.statusLabel}
                      </Badge>
                      {match.affectedLocation && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                          <MapPin className="w-3 h-3" />
                          {match.affectedLocation}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-foreground">{match.title}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-foreground bg-card border border-border px-2 py-0.5 rounded-lg">
                    <Users className="w-3 h-3 text-primary" />
                    {match.affectedResidentCount}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">{match.description}</p>
                {match.latestAdminUpdate && (
                  <p className="text-[11px] text-foreground/90 bg-background/50 rounded-lg px-2.5 py-1.5 border border-border/50">
                    <strong className="text-primary">Latest update:</strong> {match.latestAdminUpdate}
                  </p>
                )}
                <div className="flex justify-end">
                  {match.hasConfirmed ? (
                    <Badge variant="outline" className="text-emerald-400 border-emerald-500/30 gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Already Confirmed
                    </Badge>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={confirmExistingMutation.isPending}
                      onClick={() => confirmExistingMutation.mutate(match._id)}
                      className="text-xs gap-1.5"
                    >
                      <Hand className="w-3.5 h-3.5" />
                      I am facing the same issue
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowDuplicateModal(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={submitMutation.isPending}
              onClick={() => {
                setShowDuplicateModal(false);
                dispatchSubmission(true);
              }}
            >
              My issue is different — submit separately
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <CommunityIssuesModal
        open={showBoardModal}
        onOpenChange={(open) => {
          setShowBoardModal(open);
          if (!open) setBoardIssueId(null);
        }}
        hostelKey={studentHostel}
        initialIssueId={boardIssueId}
      />

      <Dialog open={previewMedia !== null} onOpenChange={(open) => { if (!open) setPreviewMedia(null); }}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[90dvh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold truncate">{previewMedia?.fileName}</DialogTitle>
          </DialogHeader>
          {previewMedia?.fileType === 'video' ? (
            <video
              src={previewMedia.url}
              controls
              playsInline
              className="w-full max-h-[65dvh] rounded-lg bg-black"
            />
          ) : previewMedia ? (
            <img
              src={previewMedia.url}
              alt={previewMedia.fileName}
              className="w-full max-h-[65dvh] object-contain rounded-lg bg-black/20"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
