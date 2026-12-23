import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { toast } from 'react-toastify';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import {
  CheckCircle, RotateCcw, MessageSquare, Calendar, User, Search,
  FileText, Phone, Home, Eye, ListChecks, AlertCircle, RefreshCw
} from 'lucide-react';

interface LeaveRequest {
  id: string;
  user_id: string;
  leaving_date: string;
  return_date: string;
  reason: string | null;
  status: string | null;
  admin_message: string | null;
  created_at: string;
  hostel: string | null;
  documentUrl?: string | null;
  documentName?: string | null;
  documentFileId?: string | null;
  parentMobile?: string | null;
  approvedDate?: string | null;
  studentName?: string;
  roomNo?: string;
  username?: string;
  parentPhone?: string | null;
}

interface MessRequestApiRecord {
  _id: string;
  userId?: { _id?: string; name?: string; username?: string } | null;
  studentId?: { name?: string; roomNo?: string; parentPhone?: string | null } | null;
  leavingDate: string;
  returnDate: string;
  reason: string | null;
  status: string | null;
  adminMessage: string | null;
  createdAt: string;
  hostel: string | null;
  documentUrl?: string | null;
  documentName?: string | null;
  parentMobile?: string | null;
  approvedDate?: string | null;
}

export default function LeaveRequests() {
  const { user, isAdmin, isWarden, loading } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const { selectedHostel } = useHostel();
  const navigate = useNavigate();
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [adminMessages, setAdminMessages] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRequests, setTotalRequests] = useState(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedHostel]);

  useEffect(() => {
    if (!loading && (!user || !hasStaffAccess)) navigate('/login?role=admin');
  }, [user, hasStaffAccess, loading, navigate]);

  const fetchRequests = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setIsLoading(true);
      setLoadError(null);
      const response = await api.get('/mess-requests', {
        params: {
          hostel: selectedHostel,
          page: currentPage,
          limit: 20,
        },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (response.data?.success) {
        const reqs = (response.data.data as MessRequestApiRecord[]).map((r) => ({
          id: r._id,
          user_id: r.userId?._id || '',
          leaving_date: r.leavingDate,
          return_date: r.returnDate,
          reason: r.reason,
          status: r.status,
          admin_message: r.adminMessage,
          created_at: r.createdAt,
          hostel: r.hostel,
          documentUrl: r.documentUrl,
          documentName: r.documentName,
          parentMobile: r.parentMobile,
          approvedDate: r.approvedDate,
          studentName: r.studentId?.name || r.userId?.name || 'Unknown',
          roomNo: r.studentId?.roomNo || 'N/A',
          username: r.userId?.username,
          parentPhone: r.studentId?.parentPhone || null,
        }));
        setRequests(reqs);
        setTotalPages(response.data.totalPages || 1);
        setTotalRequests(response.data.total ?? reqs.length);
      }
    } catch (e) {
      if (axios.isCancel(e) || controller.signal.aborted) return;
      console.error('Error fetching leave requests:', e);
      setLoadError('Failed to fetch leave requests. Please try again.');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [selectedHostel, currentPage]);

  useEffect(() => {
    if (user && hasStaffAccess) fetchRequests();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [user, hasStaffAccess, fetchRequests]);

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    setUpdatingId(id);
    const message = adminMessages[id] || null;
    
    try {
      const res = await api.put(`/mess-requests/${id}`, { status: newStatus, adminMessage: message });
      if (res.data?.parentNotificationWarning) {
        toast.warning(res.data.parentNotificationWarning);
      }
      toast.success(`Request marked as ${newStatus}`);
      setAdminMessages(prev => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      fetchRequests();
    } catch (error) {
      console.error(error);
      toast.error('Failed to update request');
    } finally {
      setUpdatingId(null);
    }
  };

  const viewDocument = async (url: string) => {
    if (url) window.open(url, '_blank');
  };

  const downloadDocument = async (url: string, name?: string | null) => {
    if (!url) return;
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = name || 'leave-document';
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error('Failed to download document:', error);
      toast.error('Could not download document');
    }
  };

  const getStatusBadge = (status: string | null) => {
    const s = status || 'pending';
    return (
      <span className={cn(
        "px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide",
        s === 'approved' && "bg-green-500/20 text-green-400 border border-green-500/30",
        s === 'pending' && "bg-yellow-500/20 text-yellow-400 border border-yellow-500/30",
        s === 'returned' && "bg-blue-500/20 text-blue-400 border border-blue-500/30",
        s === 'rejected' && "bg-red-500/20 text-red-400 border border-red-500/30",
      )}>{s}</span>
    );
  };

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter(r =>
      (r.studentName || '').toLowerCase().includes(q) ||
      (r.username || '').toLowerCase().includes(q) ||
      (r.user_id || '').toLowerCase().includes(q)
    );
  }, [requests, search]);

  const { pendingCount, approvedCount, returnedCount } = useMemo(() => ({
    pendingCount: requests.filter(r => r.status === 'pending').length,
    approvedCount: requests.filter(r => r.status === 'approved').length,
    returnedCount: requests.filter(r => r.status === 'returned').length,
  }), [requests]);

  if (loading || isLoading) {
    return (
      <div className="py-8"><InlineSkeletonList rows={5} /></div>
    );
  }

  if (loadError) {
    return (
      <Card className="border-destructive/30 bg-destructive/5">
        <CardContent className="py-12 flex flex-col items-center justify-center gap-3 text-center">
          <AlertCircle className="w-10 h-10 text-destructive" />
          <p className="text-sm text-destructive">{loadError}</p>
          <Button type="button" variant="outline" size="sm" onClick={fetchRequests} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
        {/* Top actions */}
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by student name or User ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-secondary border-border"
            />
          </div>
          <Button onClick={() => setRecordsOpen(true)} className="gap-2">
            <ListChecks className="w-4 h-4" />
            View Hostel Leave Records
          </Button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          <Card className="bg-card border-border">
            <CardContent className="p-2 sm:p-4 text-center">
              <p className="text-xl sm:text-3xl font-bold text-yellow-400">{pendingCount}</p>
              <p className="text-muted-foreground text-xs sm:text-sm mt-1">
                {totalPages > 1 ? 'Pending (Page)' : 'Pending'}
              </p>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-2 sm:p-4 text-center">
              <p className="text-xl sm:text-3xl font-bold text-green-400">{approvedCount}</p>
              <p className="text-muted-foreground text-xs sm:text-sm mt-1">
                {totalPages > 1 ? 'Approved (Page)' : 'Approved'}
              </p>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-2 sm:p-4 text-center">
              <p className="text-xl sm:text-3xl font-bold text-blue-400">{returnedCount}</p>
              <p className="text-muted-foreground text-xs sm:text-sm mt-1">
                {totalPages > 1 ? 'Returned (Page)' : 'Returned'}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Request List */}
        {filteredRequests.length === 0 ? (
          <Card className="bg-card border-border">
            <CardContent className="py-12 text-center text-muted-foreground">
              {search ? `No leave requests match "${search}"` : 'No leave requests found'}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {filteredRequests.map((request) => (
              <Card key={request.id} className="bg-card border-border overflow-hidden">
                <CardContent className="p-5">
                  <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                    <div className="flex-1 space-y-3">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-primary" />
                          <span className="text-foreground font-semibold">{request.studentName}</span>
                        </div>
                        <span className="text-muted-foreground text-sm flex items-center gap-1">
                          <Home className="w-3.5 h-3.5" /> Room {request.roomNo}
                        </span>
                        <span className="text-muted-foreground text-sm">Hostel: {request.hostel}</span>
                        {getStatusBadge(request.status)}
                      </div>

                      <div className="flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Leaving: {format(new Date(request.leaving_date), 'MMM d, yyyy')}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Return: {format(new Date(request.return_date), 'MMM d, yyyy')}</span>
                        </div>
                        {request.approvedDate && (
                          <div className="flex items-center gap-1.5 text-green-400">
                            <CheckCircle className="w-3.5 h-3.5" />
                            <span>Approved: {format(new Date(request.approvedDate), 'MMM d, yyyy')}</span>
                          </div>
                        )}
                        {(request.parentMobile || request.parentPhone) && (
                          <div className="flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5" />
                            <span>Parent: {request.parentMobile || request.parentPhone}</span>
                          </div>
                        )}
                      </div>

                      {request.reason && (
                        <div className="bg-secondary/50 rounded-lg p-3">
                          <p className="text-xs text-muted-foreground mb-1 font-medium">Reason for Leave:</p>
                          <p className="text-sm text-foreground">{request.reason}</p>
                        </div>
                      )}

                      {request.documentUrl && (
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" className="gap-2" onClick={() => viewDocument(request.documentUrl!)}>
                            <Eye className="w-3.5 h-3.5" /> View Document
                          </Button>
                          <Button size="sm" variant="outline" className="gap-2" onClick={() => downloadDocument(request.documentUrl!, request.documentName)}>
                            <FileText className="w-3.5 h-3.5" /> Download
                          </Button>
                          {request.documentName && (
                            <span className="text-xs text-muted-foreground self-center">{request.documentName}</span>
                          )}
                        </div>
                      )}

                      {request.admin_message && (
                        <div className="bg-primary/10 rounded-lg p-3 border border-primary/20">
                          <p className="text-xs text-primary mb-1 font-medium">Admin Message:</p>
                          <p className="text-sm text-foreground">{request.admin_message}</p>
                        </div>
                      )}
                    </div>

                    {request.status !== 'returned' && (
                      <div className="flex flex-col gap-2 lg:w-64 shrink-0">
                        <div className="flex items-center gap-1.5 mb-1">
                          <MessageSquare className="w-3.5 h-3.5 text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">Message (optional)</span>
                        </div>
                        <Textarea
                          placeholder="Type a message..."
                          value={adminMessages[request.id] || ''}
                          onChange={(e) => setAdminMessages(prev => ({ ...prev, [request.id]: e.target.value }))}
                          className="text-sm min-h-[60px] bg-secondary border-border"
                        />
                        <div className="flex gap-2">
                          {request.status === 'pending' && (
                            <Button
                              size="sm"
                              className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                              onClick={() => handleUpdateStatus(request.id, 'approved')}
                              disabled={updatingId === request.id}
                            >
                              <CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve
                            </Button>
                          )}
                          {request.status === 'approved' && (
                            <Button
                              size="sm"
                              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                              onClick={() => handleUpdateStatus(request.id, 'returned')}
                              disabled={updatingId === request.id}
                            >
                              <RotateCcw className="w-3.5 h-3.5 mr-1" /> Mark Returned
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              Page {currentPage} of {totalPages} ({totalRequests} Total)
            </span>
            <Pagination className="w-auto mx-0">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                  />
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

        {/* All Hostel Leave Records Modal */}
        <Dialog open={recordsOpen} onOpenChange={setRecordsOpen}>
          <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto bg-card border-border">
            <DialogHeader>
              <DialogTitle className="text-foreground flex items-center gap-2">
                <ListChecks className="w-5 h-5 text-primary" />
                All Hostel Leave Records — {selectedHostel}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              {requests.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">No leave records found</p>
              ) : (
                requests.map((r) => (
                  <div key={r.id} className="p-4 rounded-xl bg-secondary border border-border space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-semibold text-foreground">{r.studentName}</span>
                      <span className="text-xs text-muted-foreground">Room {r.roomNo}</span>
                      <span className="text-xs text-muted-foreground">Hostel: {r.hostel}</span>
                      {getStatusBadge(r.status)}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs text-muted-foreground">
                      <span>Leaving: {format(new Date(r.leaving_date), 'MMM d, yyyy')}</span>
                      <span>Return: {format(new Date(r.return_date), 'MMM d, yyyy')}</span>
                      <span>Approved: {r.approvedDate ? format(new Date(r.approvedDate), 'MMM d, yyyy') : '—'}</span>
                      <span>Parent: {r.parentMobile || r.parentPhone || '—'}</span>
                    </div>
                    {r.reason && <p className="text-sm text-foreground"><span className="text-muted-foreground">Reason:</span> {r.reason}</p>}
                    {r.documentUrl && (
                      <div className="flex gap-2 flex-wrap">
                        <Button size="sm" variant="outline" className="gap-2" onClick={() => viewDocument(r.documentUrl!)}>
                          <Eye className="w-3.5 h-3.5" /> View
                        </Button>
                        <Button size="sm" variant="outline" className="gap-2" onClick={() => downloadDocument(r.documentUrl!, r.documentName)}>
                          <FileText className="w-3.5 h-3.5" /> Download
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </DialogContent>
        </Dialog>
    </div>
  );
}
