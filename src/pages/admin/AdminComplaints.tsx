import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'react-toastify';
import { motion } from 'framer-motion';
import { MessageSquare, CheckCircle, Clock, XCircle, AlertCircle, RefreshCw, Eye, Video, Trash2, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatBytes } from '@/utils/mediaCompression';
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

interface Complaint {
  id: string;
  title: string;
  description: string;
  status: string;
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
  status?: string;
  createdAt: string;
  attachments?: ComplaintAttachmentMeta[];
  mediaCleanedAt?: string | null;
  mediaPurgedCount?: number;
  userId: Complaint['userId'];
  studentId: Complaint['studentId'];
}

export default function AdminComplaints() {
  const { user, isAdmin, isWarden, loading } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const { selectedHostel } = useHostel();
  const navigate = useNavigate();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalComplaints, setTotalComplaints] = useState(0);
  const [previewMedia, setPreviewMedia] = useState<{ url: string; fileName: string; fileType: 'image' | 'video' } | null>(null);
  const [loadingAttachmentId, setLoadingAttachmentId] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedHostel]);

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
      const response = await api.get('/complaints', {
        params: {
          hostel: selectedHostel,
          page: currentPage,
          limit: 20,
        },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (response.data?.success) {
        const mapped = (response.data.data || []).map((c: ComplaintApiRecord) => ({
          id: c._id,
          title: c.title,
          description: c.description,
          status: c.status || 'pending',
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
  }, [selectedHostel, currentPage]);

  useEffect(() => {
    if (user && hasStaffAccess) {
      fetchComplaints();
    }
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [user, hasStaffAccess, fetchComplaints]);

  const updateStatus = async (id: string, status: string) => {
    try {
      const res = await api.put(`/complaints/${id}`, { status });
      const purged = res.data?.mediaPurgedCount || 0;
      if (status === 'resolved' && purged > 0) {
        toast.success(`Complaint resolved — ${purged} media file(s) automatically deleted.`);
      } else {
        toast.success(`Complaint marked as ${status}`);
      }
      fetchComplaints();
    } catch (error) {
      console.error('Error updating complaint:', error);
      toast.error('Failed to update complaint');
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

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'resolved':
        return <Badge className="bg-green-500/20 text-green-400 border-green-500/30">Resolved</Badge>;
      case 'in_progress':
        return <Badge className="bg-yellow-500/20 text-yellow-400 border-yellow-500/30">In Progress</Badge>;
      case 'rejected':
        return <Badge className="bg-red-500/20 text-red-400 border-red-500/30">Rejected</Badge>;
      default:
        return <Badge className="bg-primary/20 text-primary border-primary/30">Pending</Badge>;
    }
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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-lg sm:text-xl font-bold text-foreground">
          All Complaints - {selectedHostel}
        </h2>
        <Badge variant="outline" className="text-primary border-primary w-fit">
          {totalComplaints} Total
        </Badge>
      </div>

      <div className="space-y-3 sm:space-y-4">
        {complaints.length > 0 ? (
          complaints.map((complaint, index) => (
            <motion.div
              key={complaint.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <Card className="bg-card border-border hover:border-primary/30 transition-colors">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
                        <MessageSquare className="w-5 h-5 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-foreground text-lg">{complaint.title}</CardTitle>
                        <p className="text-xs text-muted-foreground">
                          By {getStudentName(complaint)} • {new Date(complaint.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    {getStatusBadge(complaint.status)}
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground mb-4">{complaint.description}</p>
                  {Array.isArray(complaint.attachments) && complaint.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-4">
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
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground mb-3">
                      <Trash2 className="w-3 h-3" />
                      {complaint.mediaPurgedCount || 0} media file(s) auto-deleted on resolution
                    </p>
                  )}
                  {complaint.status !== 'resolved' && complaint.status !== 'rejected' && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(complaint.id, 'in_progress')}
                        className="text-yellow-400 border-yellow-400/30 hover:bg-yellow-400/10"
                      >
                        <Clock className="w-4 h-4 mr-1" />
                        In Progress
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(complaint.id, 'resolved')}
                        className="text-green-400 border-green-400/30 hover:bg-green-400/10"
                      >
                        <CheckCircle className="w-4 h-4 mr-1" />
                        Resolved
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => updateStatus(complaint.id, 'rejected')}
                        className="text-red-400 border-red-400/30 hover:bg-red-400/10"
                      >
                        <XCircle className="w-4 h-4 mr-1" />
                        Reject
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          ))
        ) : (
          <Card className="bg-card border-border">
            <CardContent className="py-12 text-center">
              <MessageSquare className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">No complaints found for {selectedHostel}</p>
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
