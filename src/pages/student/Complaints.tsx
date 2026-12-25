import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { useStudentProfile } from '@/hooks/useStudentProfile';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/utils/errorHandling';
import { useDebounce } from '@/hooks/useDebounce';
import {
  COMPLAINT_MEDIA_LIMITS,
  formatBytes,
  prepareComplaintMediaFile,
  type CompressedMediaResult,
} from '@/utils/mediaCompression';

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
  status: string;
  adminReply?: string;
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
  const [selectedMedia, setSelectedMedia] = useState<SelectedMediaItem[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<{ url: string; fileName: string; fileType: 'image' | 'video' } | null>(null);
  const [loadingAttachmentId, setLoadingAttachmentId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 300);
  const [page, setPage] = useState(1);

  const studentHostel = studentProfile?.hostel ?? profile?.hostel ?? null;
  const scopeKey = `${user?.id || 'anon'}:${user?.organizationId || 'none'}`;

  useEffect(() => {
    return () => {
      selectedMedia.forEach((m) => URL.revokeObjectURL(m.previewUrl));
    };
  }, [selectedMedia]);

  useEffect(() => {
    if (!loading && !user) navigate('/login');
    if (!loading && isAdmin) navigate('/admin/dashboard');
  }, [user, loading, isAdmin, navigate]);

  // Reset page when filter or search changes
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

  const submitMutation = useMutation({
    mutationFn: async (payload: {
      title: string;
      description: string;
      hostel: string | null;
      media: SelectedMediaItem[];
    }) => {
      if (payload.media.length > 0) {
        const formData = new FormData();
        formData.append('title', payload.title);
        formData.append('description', payload.description);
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
      selectedMedia.forEach((m) => URL.revokeObjectURL(m.previewUrl));
      setSelectedMedia([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setTitle('');
      setDescription('');
      setPage(1);
      await queryClient.invalidateQueries({ queryKey: ['student-complaints', scopeKey] });
    },
    onError: (err) => {
      toast.error(getErrorMessage(err, 'Failed to submit complaint'));
    },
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error('Please fill in all fields');
      return;
    }
    submitMutation.mutate({
      title: title.trim(),
      description: description.trim(),
      hostel: studentHostel,
      media: selectedMedia,
    });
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
                    Images are auto-compressed and all media is deleted once resolved.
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

              <Button type="submit" disabled={submitMutation.isPending || isCompressing} className="w-full sm:w-auto">
                {submitMutation.isPending ? 'Submitting...' : (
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
                {(['all', 'pending', 'in_progress', 'resolved', 'rejected'] as const).map((s) => (
                  <Button
                    key={s}
                    type="button"
                    size="sm"
                    variant={statusFilter === s ? 'default' : 'outline'}
                    onClick={() => setStatusFilter(s)}
                    className="h-7 px-2.5 text-xs capitalize"
                  >
                    {s === 'all' ? 'All' : s.replace('_', ' ')}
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
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-foreground font-medium">{complaint.title}</h4>
                      <span
                        className={cn(
                          'px-3 py-1 rounded-full text-xs font-medium shrink-0',
                          complaint.status === 'resolved' && 'bg-success/20 text-success',
                          complaint.status === 'pending' && 'bg-warning/20 text-warning',
                          complaint.status === 'in_progress' && 'bg-info/20 text-info',
                          complaint.status === 'rejected' && 'bg-destructive/20 text-destructive'
                        )}
                      >
                        {complaint.status === 'in_progress'
                          ? 'In Progress'
                          : complaint.status.charAt(0).toUpperCase() + complaint.status.slice(1)}
                      </span>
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
                    {complaint.adminReply && (
                      <div className="p-2.5 rounded-lg bg-background/60 border border-border/60 text-xs text-foreground/90 flex items-start gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-primary">Admin Reply: </span>
                          {complaint.adminReply}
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
