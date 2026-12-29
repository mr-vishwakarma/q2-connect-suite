import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'react-toastify';
import { motion } from 'framer-motion';
import {
  MessageSquare,
  CheckCircle,
  Clock,
  XCircle,
  AlertCircle,
  RefreshCw,
  Eye,
  Video,
  Trash2,
  Loader2,
  Megaphone,
  Link2,
  RotateCcw,
  Users,
  Send,
  History,
  MapPin,
  EyeOff,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatBytes } from '@/utils/mediaCompression';
import { getErrorMessage } from '@/utils/errorHandling';
import { cn } from '@/lib/utils';
import { useCommunityIssuesSocket } from '@/hooks/useCommunityIssuesSocket';
import {
  AFFECTED_SCOPE_OPTIONS,
  COMPLAINT_CATEGORY_OPTIONS,
  communityIssuesService,
  getCategoryLabel,
  getStatusBadgeClasses,
  getStatusLabel,
  type AffectedScope,
  type ComplaintCategory,
} from '@/services/api/communityIssues.service';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';

interface ComplaintAttachmentMeta {
  mediaId: string;
  fileName: string;
  mimeType: string;
  fileType: 'image' | 'video';
  size: number;
}

interface StatusHistoryEntry {
  _id?: string;
  previousStatus: string | null;
  newStatus: string;
  note?: string;
  updatedByName?: string;
  updatedByRole?: string;
  updatedAt: string;
}

interface Complaint {
  id: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  status: string;
  visibility: 'individual' | 'community';
  isPotentialCommon: boolean;
  publicationStatus: string;
  affectedScope: AffectedScope;
  affectedLocation: string;
  affectedFloor: string;
  affectedFacility: string;
  canonicalComplaintId: string | null;
  linkedReportCount: number;
  confirmationCount: number;
  latestAdminUpdate: string | null;
  statusHistory: StatusHistoryEntry[];
  createdAt: string;
  attachments?: ComplaintAttachmentMeta[];
  mediaCleanedAt?: string | null;
  mediaPurgedCount?: number;
  userId: { name?: string; username?: string } | string;
  studentId: { name?: string; roomNo?: string } | string | null;
}

interface ComplaintApiRecord {
  _id: string;
  title: string;
  description: string;
  category?: ComplaintCategory;
  status?: string;
  visibility?: 'individual' | 'community';
  isPotentialCommon?: boolean;
  publicationStatus?: string;
  affectedScope?: AffectedScope;
  affectedLocation?: string;
  affectedFloor?: string;
  affectedFacility?: string;
  canonicalComplaintId?: string | null;
  linkedReportCount?: number;
  confirmationCount?: number;
  confirmations?: Array<{ userId: string }>;
  latestAdminUpdate?: string | null;
  adminReply?: string | null;
  statusHistory?: StatusHistoryEntry[];
  createdAt: string;
  attachments?: ComplaintAttachmentMeta[];
  mediaCleanedAt?: string | null;
  mediaPurgedCount?: number;
  userId: Complaint['userId'];
  studentId: Complaint['studentId'];
}

interface LinkedReport {
  _id: string;
  title: string;
  description: string;
  status: string;
  createdAt: string;
  userId?: { name?: string; username?: string } | null;
  studentId?: { name?: string; roomNo?: string } | null;
}

export default function AdminComplaints() {
  const { user, isAdmin, isWarden, loading } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const { selectedHostel } = useHostel();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<'all' | 'community'>(
    searchParams.get('tab') === 'community' ? 'community' : 'all'
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [publishedIssues, setPublishedIssues] = useState<Array<{ _id: string; title: string; status: string; category: string }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalComplaints, setTotalComplaints] = useState(0);

  const [previewMedia, setPreviewMedia] = useState<{ url: string; fileName: string; fileType: 'image' | 'video' } | null>(null);
  const [loadingAttachmentId, setLoadingAttachmentId] = useState<string | null>(null);

  // Dialog states
  const [publishTarget, setPublishTarget] = useState<Complaint | null>(null);
  const [publishCategory, setPublishCategory] = useState<ComplaintCategory>('maintenance');
  const [publishScope, setPublishScope] = useState<AffectedScope>('common_area');
  const [publishFloor, setPublishFloor] = useState('');
  const [publishLocation, setPublishLocation] = useState('');
  const [publishNote, setPublishNote] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);

  const [linkTarget, setLinkTarget] = useState<Complaint | null>(null);
  const [selectedCanonicalId, setSelectedCanonicalId] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [isLinking, setIsLinking] = useState(false);

  const [updateTarget, setUpdateTarget] = useState<Complaint | null>(null);
  const [updateMessage, setUpdateMessage] = useState('');
  const [isPostingUpdate, setIsPostingUpdate] = useState(false);

  const [statusTarget, setStatusTarget] = useState<{ complaint: Complaint; nextStatus: string } | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const [historyTarget, setHistoryTarget] = useState<Complaint | null>(null);
  const [linkedReports, setLinkedReports] = useState<LinkedReport[]>([]);
  const [linkedLoading, setLinkedLoading] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  useCommunityIssuesSocket(selectedHostel, Boolean(user && hasStaffAccess));

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedHostel, activeTab, categoryFilter, statusFilter]);

  useEffect(() => {
    if (!loading && (!user || !hasStaffAccess)) {
      navigate('/login?role=admin');
    }
  }, [user, hasStaffAccess, loading, navigate]);

  const fetchComplaints = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setIsLoading(true);
      setLoadError(null);
      const params: Record<string, string | number> = {
        hostel: selectedHostel,
        page: currentPage,
        limit: 20,
      };
      if (activeTab === 'community') {
        params.visibility = 'community';
        params.publicationStatus = 'published';
      }
      if (categoryFilter !== 'all') params.category = categoryFilter;
      if (statusFilter !== 'all') params.status = statusFilter;

      const response = await api.get('/complaints', { params, signal: controller.signal });
      if (controller.signal.aborted) return;

      if (response.data?.success) {
        const mapped = (response.data.data || []).map((c: ComplaintApiRecord) => ({
          id: c._id,
          title: c.title,
          description: c.description,
          category: c.category || 'other',
          status: c.status || 'pending',
          visibility: c.visibility || 'individual',
          isPotentialCommon: Boolean(c.isPotentialCommon),
          publicationStatus: c.publicationStatus || 'private',
          affectedScope: c.affectedScope || 'room',
          affectedLocation: c.affectedLocation || '',
          affectedFloor: c.affectedFloor || '',
          affectedFacility: c.affectedFacility || '',
          canonicalComplaintId: c.canonicalComplaintId || null,
          linkedReportCount: Number(c.linkedReportCount || 0),
          confirmationCount: Number(c.confirmationCount || (c.confirmations?.length ?? 1)),
          latestAdminUpdate: c.latestAdminUpdate || c.adminReply || null,
          statusHistory: Array.isArray(c.statusHistory) ? c.statusHistory : [],
          createdAt: c.createdAt,
          attachments: c.attachments || [],
          mediaCleanedAt: c.mediaCleanedAt || null,
          mediaPurgedCount: c.mediaPurgedCount || 0,
          userId: c.userId,
          studentId: c.studentId,
        }));
        setComplaints(mapped);
        setTotalPages(response.data.totalPages || 1);
        setTotalComplaints(response.data.total || 0);
      }
    } catch (error) {
      if (axios.isCancel(error) || controller.signal.aborted) return;
      console.error('Error fetching complaints:', error);
      setLoadError('Failed to fetch complaints. Please try again.');
      toast.error('Failed to fetch complaints');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [selectedHostel, currentPage, activeTab, categoryFilter, statusFilter]);

  useEffect(() => {
    if (user && hasStaffAccess) {
      fetchComplaints();
    }
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [user, hasStaffAccess, fetchComplaints]);

  const openLinkDialog = async (complaint: Complaint) => {
    setLinkTarget(complaint);
    setSelectedCanonicalId('');
    setLinkNote('');
    try {
      const res = await communityIssuesService.list({
        hostel: selectedHostel,
        status: 'all',
        limit: 50,
      });
      setPublishedIssues((res.data || []).filter((i) => i._id !== complaint.id));
    } catch {
      setPublishedIssues([]);
    }
  };

  const openPublishDialog = (complaint: Complaint) => {
    setPublishTarget(complaint);
    setPublishCategory(complaint.category || 'maintenance');
    setPublishScope(complaint.affectedScope === 'room' ? 'common_area' : complaint.affectedScope);
    setPublishFloor(complaint.affectedFloor || '');
    setPublishLocation(complaint.affectedLocation || '');
    setPublishNote('');
  };

  const openHistoryDialog = async (complaint: Complaint) => {
    setHistoryTarget(complaint);
    setLinkedReports([]);
    setLinkedLoading(true);
    try {
      const res = await communityIssuesService.getLinkedReports(complaint.id);
      setLinkedReports(res?.reports || []);
    } catch {
      setLinkedReports([]);
    } finally {
      setLinkedLoading(false);
    }
  };

  const handleConfirmPublish = async () => {
    if (!publishTarget) return;
    setIsPublishing(true);
    try {
      const res = await communityIssuesService.publish(publishTarget.id, {
        category: publishCategory,
        affectedScope: publishScope,
        affectedFloor: publishFloor.trim(),
        affectedLocation: publishLocation.trim(),
        adminNote: publishNote.trim(),
      });
      toast.success(res.message || 'Published to community board.');
      setPublishTarget(null);
      fetchComplaints();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to publish complaint.'));
    } finally {
      setIsPublishing(false);
    }
  };

  const handleUnpublish = async (id: string) => {
    try {
      await communityIssuesService.unpublish(id);
      toast.info('Removed from community issues board.');
      fetchComplaints();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to unpublish issue.'));
    }
  };

  const handleConfirmLink = async () => {
    if (!linkTarget || !selectedCanonicalId) {
      toast.error('Please select a target community issue.');
      return;
    }
    setIsLinking(true);
    try {
      const res = await communityIssuesService.linkDuplicate(linkTarget.id, selectedCanonicalId, linkNote.trim());
      toast.success(res.message || 'Complaint linked to community issue.');
      setLinkTarget(null);
      fetchComplaints();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to link complaint.'));
    } finally {
      setIsLinking(false);
    }
  };

  const handlePostAdminUpdate = async () => {
    if (!updateTarget || !updateMessage.trim()) {
      toast.error('Please enter an update message.');
      return;
    }
    setIsPostingUpdate(true);
    try {
      await communityIssuesService.addAdminUpdate(updateTarget.id, updateMessage.trim());
      toast.success('Administration update posted.');
      setUpdateTarget(null);
      setUpdateMessage('');
      fetchComplaints();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to post update.'));
    } finally {
      setIsPostingUpdate(false);
    }
  };

  const handleSubmitStatusChange = async () => {
    if (!statusTarget) return;
    setIsUpdatingStatus(true);
    try {
      const { complaint, nextStatus } = statusTarget;
      const res = await api.put(`/complaints/${complaint.id}`, {
        status: nextStatus,
        ...(statusNote.trim() ? { statusNote: statusNote.trim(), adminReply: statusNote.trim() } : {}),
      });
      const purged = res.data?.mediaPurgedCount || 0;
      if (nextStatus === 'resolved' && purged > 0) {
        toast.success(`Complaint resolved — ${purged} media file(s) automatically deleted.`);
      } else {
        toast.success(`Issue marked as ${getStatusLabel(nextStatus)}`);
      }
      setStatusTarget(null);
      setStatusNote('');
      fetchComplaints();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update status'));
    } finally {
      setIsUpdatingStatus(false);
    }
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
    } catch {
      toast.error('Attachment unavailable or already deleted.');
    } finally {
      setLoadingAttachmentId(null);
    }
  };

  const getStudentName = (c: Complaint) => {
    if (c.userId && typeof c.userId === 'object' && c.userId.name) return c.userId.name;
    if (c.studentId && typeof c.studentId === 'object' && c.studentId.name) return c.studentId.name;
    return 'Unknown';
  };

  if (loading || isLoading) {
    return (
      <div className="py-8">
        <InlineSkeletonList rows={5} />
      </div>
    );
  }

  if (loadError) {
    return (
      <Card className="border-destructive/30 bg-destructive/5">
        <CardContent className="py-12 flex flex-col items-center justify-center gap-3 text-center">
          <AlertCircle className="w-10 h-10 text-destructive" />
          <p className="text-sm text-destructive">{loadError}</p>
          <Button type="button" variant="outline" size="sm" onClick={fetchComplaints} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-foreground">
            Complaints &amp; Community Issues — {selectedHostel}
          </h2>
          <p className="text-xs text-muted-foreground">
            Classify shared issues, publish to the resident board, group duplicates, and post live status updates.
          </p>
        </div>
        <Badge variant="outline" className="text-primary border-primary w-fit">
          {totalComplaints} Total
        </Badge>
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'all' | 'community')}>
          <TabsList>
            <TabsTrigger value="all" className="text-xs gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              All Complaints
            </TabsTrigger>
            <TabsTrigger value="community" className="text-xs gap-1.5">
              <Megaphone className="w-3.5 h-3.5" />
              Community Board
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[150px] h-8 text-xs bg-secondary border-border">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {COMPLAINT_CATEGORY_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[150px] h-8 text-xs bg-secondary border-border">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="open">Open / Active</SelectItem>
              <SelectItem value="acknowledged">Acknowledged</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="resolved">Resolved</SelectItem>
              <SelectItem value="reopened">Reopened</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-3 sm:space-y-4">
        {complaints.length > 0 ? (
          complaints.map((complaint, index) => {
            const isPublished = complaint.visibility === 'community' && complaint.publicationStatus === 'published';
            const roomNo = complaint.studentId && typeof complaint.studentId === 'object' ? complaint.studentId.roomNo : null;
            return (
              <motion.div
                key={complaint.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(index * 0.03, 0.25) }}
              >
                <Card className={cn('bg-card border-border hover:border-primary/30 transition-colors', isPublished && 'border-primary/30')}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', isPublished ? 'bg-primary/20 text-primary' : 'bg-secondary text-muted-foreground')}>
                          {isPublished ? <Megaphone className="w-5 h-5" /> : <MessageSquare className="w-5 h-5" />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <Badge variant="outline" className="text-[10px]">
                              {getCategoryLabel(complaint.category)}
                            </Badge>
                            {isPublished && (
                              <Badge className="text-[10px] bg-primary/15 text-primary border border-primary/30">
                                Published · Community
                              </Badge>
                            )}
                            {!isPublished && complaint.isPotentialCommon && !complaint.canonicalComplaintId && (
                              <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-400">
                                Suggested Common Issue
                              </Badge>
                            )}
                            {complaint.canonicalComplaintId && (
                              <Badge variant="outline" className="text-[10px] border-sky-500/40 text-sky-400 gap-1">
                                <Link2 className="w-3 h-3" />
                                Linked Duplicate
                              </Badge>
                            )}
                            {(isPublished || complaint.confirmationCount > 1) && (
                              <Badge variant="outline" className="text-[10px] gap-1">
                                <Users className="w-3 h-3 text-primary" />
                                {complaint.confirmationCount} affected
                              </Badge>
                            )}
                            {complaint.linkedReportCount > 0 && (
                              <Badge variant="outline" className="text-[10px] gap-1">
                                <Link2 className="w-3 h-3" />
                                {complaint.linkedReportCount} linked
                              </Badge>
                            )}
                          </div>
                          <CardTitle className="text-foreground text-base sm:text-lg">{complaint.title}</CardTitle>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            By {getStudentName(complaint)}
                            {roomNo ? ` (Room ${roomNo})` : ''}
                            {' · '}
                            {new Date(complaint.createdAt).toLocaleString()}
                            {complaint.affectedLocation && (
                              <span className="inline-flex items-center gap-0.5 ml-2">
                                <MapPin className="w-3 h-3" />
                                {complaint.affectedLocation}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <Badge variant="outline" className={cn('text-xs shrink-0', getStatusBadgeClasses(complaint.status))}>
                        {getStatusLabel(complaint.status)}
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    <p className="text-sm text-muted-foreground">{complaint.description}</p>

                    {complaint.latestAdminUpdate && (
                      <div className="p-2.5 rounded-lg bg-secondary/40 border border-border/60 text-xs text-foreground">
                        <span className="font-semibold text-primary">Latest Update: </span>
                        {complaint.latestAdminUpdate}
                      </div>
                    )}

                    {Array.isArray(complaint.attachments) && complaint.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {complaint.attachments.map((att) => (
                          <Button
                            key={att.mediaId}
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={loadingAttachmentId === att.mediaId}
                            onClick={() => handleOpenAttachment(complaint.id, att)}
                            className="h-7 px-2.5 text-[11px] gap-1.5"
                          >
                            {loadingAttachmentId === att.mediaId ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : att.fileType === 'video' ? (
                              <Video className="w-3 h-3 text-primary" />
                            ) : (
                              <Eye className="w-3 h-3 text-primary" />
                            )}
                            <span className="max-w-[160px] truncate">{att.fileName}</span>
                            <span className="text-muted-foreground">({formatBytes(att.size)})</span>
                          </Button>
                        ))}
                      </div>
                    )}

                    {complaint.mediaCleanedAt && (!complaint.attachments || complaint.attachments.length === 0) && (
                      <p className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Trash2 className="w-3 h-3" />
                        {complaint.mediaPurgedCount || 0} media file(s) auto-deleted on resolution
                      </p>
                    )}

                    {/* Action Bar */}
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-border/50">
                      {complaint.status !== 'resolved' && complaint.status !== 'rejected' && (
                        <>
                          {complaint.status === 'pending' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => { setStatusNote(''); setStatusTarget({ complaint, nextStatus: 'acknowledged' }); }}
                              className="h-8 text-xs text-sky-400 border-sky-400/30 hover:bg-sky-400/10"
                            >
                              Acknowledge
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setStatusNote(''); setStatusTarget({ complaint, nextStatus: 'in_progress' }); }}
                            className="h-8 text-xs text-amber-400 border-amber-400/30 hover:bg-amber-400/10 gap-1"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            In Progress
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setStatusNote(''); setStatusTarget({ complaint, nextStatus: 'resolved' }); }}
                            className="h-8 text-xs text-emerald-400 border-emerald-400/30 hover:bg-emerald-400/10 gap-1"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            Resolve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setStatusNote(''); setStatusTarget({ complaint, nextStatus: 'rejected' }); }}
                            className="h-8 text-xs text-red-400 border-red-400/30 hover:bg-red-400/10 gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </Button>
                        </>
                      )}

                      {complaint.status === 'resolved' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => { setStatusNote(''); setStatusTarget({ complaint, nextStatus: 'reopened' }); }}
                          className="h-8 text-xs text-orange-400 border-orange-400/30 hover:bg-orange-400/10 gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reopen
                        </Button>
                      )}

                      {!isPublished && !complaint.canonicalComplaintId && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openPublishDialog(complaint)}
                            className="h-8 text-xs text-primary border-primary/40 hover:bg-primary/10 gap-1"
                          >
                            <Megaphone className="w-3.5 h-3.5" />
                            Publish to Board
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openLinkDialog(complaint)}
                            className="h-8 text-xs gap-1"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            Group Duplicate
                          </Button>
                        </>
                      )}

                      {isPublished && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleUnpublish(complaint.id)}
                          className="h-8 text-xs gap-1"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          Unpublish
                        </Button>
                      )}

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setUpdateMessage(''); setUpdateTarget(complaint); }}
                        className="h-8 text-xs gap-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Add Update
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openHistoryDialog(complaint)}
                        className="h-8 text-xs gap-1"
                      >
                        <History className="w-3.5 h-3.5" />
                        History &amp; Linked
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })
        ) : (
          <Card className="bg-card border-border">
            <CardContent className="py-12 text-center">
              <MessageSquare className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">
                {activeTab === 'community'
                  ? `No published community issues for ${selectedHostel}`
                  : `No complaints found for ${selectedHostel}`}
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex justify-center">
          <Pagination>
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                />
              </PaginationItem>
              <PaginationItem>
                <span className="text-sm px-4">
                  Page {currentPage} of {totalPages}
                </span>
              </PaginationItem>
              <PaginationItem>
                <PaginationNext
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className={currentPage === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}

      {/* Publish to Community Board Dialog */}
      <Dialog open={publishTarget !== null} onOpenChange={(o) => { if (!o) setPublishTarget(null); }}>
        <DialogContent className="max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Publish to Community Issues Board</DialogTitle>
            <DialogDescription className="text-xs">
              Residents of this hostel will see this shared issue (without private phone, email, room #, or attachments). Reporter name only appears if they opted in.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Category</Label>
                <Select value={publishCategory} onValueChange={(v) => setPublishCategory(v as ComplaintCategory)}>
                  <SelectTrigger className="bg-secondary border-border h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMPLAINT_CATEGORY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Affected Scope</Label>
                <Select value={publishScope} onValueChange={(v) => setPublishScope(v as AffectedScope)}>
                  <SelectTrigger className="bg-secondary border-border h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AFFECTED_SCOPE_OPTIONS.filter((o) => o.value !== 'room').map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Floor (Optional)</Label>
                <Input value={publishFloor} onChange={(e) => setPublishFloor(e.target.value)} placeholder="e.g., Floor 2" className="bg-secondary border-border h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Location / Facility</Label>
                <Input value={publishLocation} onChange={(e) => setPublishLocation(e.target.value)} placeholder="e.g., Block A Washroom" className="bg-secondary border-border h-9 text-xs" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Initial Admin Note (Optional)</Label>
              <Textarea value={publishNote} onChange={(e) => setPublishNote(e.target.value)} placeholder="e.g., Maintenance team is inspecting the supply." className="bg-secondary border-border text-xs min-h-[75px]" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setPublishTarget(null)}>Cancel</Button>
            <Button size="sm" disabled={isPublishing} onClick={handleConfirmPublish}>
              {isPublishing ? 'Publishing...' : 'Publish Issue'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Link Duplicate Dialog */}
      <Dialog open={linkTarget !== null} onOpenChange={(o) => { if (!o) setLinkTarget(null); }}>
        <DialogContent className="max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Group Duplicate Complaint</DialogTitle>
            <DialogDescription className="text-xs">
              Link &ldquo;{linkTarget?.title}&rdquo; to an existing published community issue. Original record and attachments are kept for audit.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Select Target Community Issue</Label>
              <Select value={selectedCanonicalId} onValueChange={setSelectedCanonicalId}>
                <SelectTrigger className="bg-secondary border-border h-9 text-xs">
                  <SelectValue placeholder="Choose a published issue..." />
                </SelectTrigger>
                <SelectContent>
                  {publishedIssues.map((issue) => (
                    <SelectItem key={issue._id} value={issue._id}>
                      {issue.title} ({getStatusLabel(issue.status)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Note (Optional)</Label>
              <Input value={linkNote} onChange={(e) => setLinkNote(e.target.value)} placeholder="Reason for grouping..." className="bg-secondary border-border h-9 text-xs" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setLinkTarget(null)}>Cancel</Button>
            <Button size="sm" disabled={isLinking || !selectedCanonicalId} onClick={handleConfirmLink}>
              {isLinking ? 'Linking...' : 'Link Report'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Admin Update Dialog */}
      <Dialog open={updateTarget !== null} onOpenChange={(o) => { if (!o) setUpdateTarget(null); }}>
        <DialogContent className="max-w-lg bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Post Administration Update</DialogTitle>
            <DialogDescription className="text-xs">
              Add a progress update for &ldquo;{updateTarget?.title}&rdquo;. Affected residents will be notified.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={updateMessage}
            onChange={(e) => setUpdateMessage(e.target.value)}
            placeholder="e.g., Plumber arrived and expects water supply to resume by 7:00 PM."
            className="bg-secondary border-border text-xs min-h-[100px]"
            maxLength={800}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setUpdateTarget(null)}>Cancel</Button>
            <Button size="sm" disabled={isPostingUpdate || !updateMessage.trim()} onClick={handlePostAdminUpdate}>
              {isPostingUpdate ? 'Posting...' : 'Post Update'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Status Change Dialog */}
      <Dialog open={statusTarget !== null} onOpenChange={(o) => { if (!o) setStatusTarget(null); }}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Update Status to {getStatusLabel(statusTarget?.nextStatus)}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Add an optional note explaining this status change. Published community issues notify affected residents.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={statusNote}
            onChange={(e) => setStatusNote(e.target.value)}
            placeholder="Optional note for residents and audit history..."
            className="bg-secondary border-border text-xs min-h-[90px]"
            maxLength={600}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setStatusTarget(null)}>Cancel</Button>
            <Button size="sm" disabled={isUpdatingStatus} onClick={handleSubmitStatusChange}>
              {isUpdatingStatus ? 'Updating...' : 'Confirm Status'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* History & Linked Reports Dialog */}
      <Dialog open={historyTarget !== null} onOpenChange={(o) => { if (!o) setHistoryTarget(null); }}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[85dvh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Audit History &amp; Linked Reports</DialogTitle>
            <DialogDescription className="text-xs">
              {historyTarget?.title} · {historyTarget?.confirmationCount || 1} resident(s) affected
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Status History</h4>
              {(historyTarget?.statusHistory || []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No status history recorded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {(historyTarget?.statusHistory || []).map((h, idx) => (
                    <div key={h._id || idx} className="p-2.5 rounded-lg bg-secondary/30 border border-border/50 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {h.previousStatus ? `${getStatusLabel(h.previousStatus)} → ` : ''}
                          {getStatusLabel(h.newStatus)}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(h.updatedAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        By {h.updatedByName || 'System'} ({h.updatedByRole || 'system'})
                      </p>
                      {h.note && <p className="text-xs text-foreground/90">{h.note}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Associated Individual Reports ({linkedReports.length})
              </h4>
              {linkedLoading ? (
                <InlineSkeletonList rows={2} />
              ) : linkedReports.length === 0 ? (
                <p className="text-xs text-muted-foreground">No duplicate individual reports linked yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {linkedReports.map((r) => (
                    <div key={r._id} className="p-2.5 rounded-lg bg-secondary/30 border border-border/50 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{r.title}</span>
                        <span className="text-[10px] text-muted-foreground">{new Date(r.createdAt).toLocaleDateString()}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground line-clamp-2">{r.description}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {r.userId?.name || r.studentId?.name || 'Resident'}
                        {r.studentId?.roomNo ? ` (Room ${r.studentId.roomNo})` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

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
    </div>
  );
}
