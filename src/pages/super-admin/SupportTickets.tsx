import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import {
  Building2,
  Clock,
  LifeBuoy,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Settings2,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { getSocket } from '@/lib/api';
import {
  ALLOWED_TRANSITIONS,
  SupportTicket,
  SupportTicketMessage,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TicketPriority,
  TicketStatus,
  supportTicketService,
} from '@/services/api/supportTicket.service';
import { formatDateDMY, formatDateTimeSafe } from '@/utils/dateUtils';
import { getErrorMessage } from '@/utils/errorHandling';
import { TicketStatusBadge } from '@/components/support/TicketStatusBadge';
import { TicketPriorityBadge } from '@/components/support/TicketPriorityBadge';
import { TicketAttachmentList } from '@/components/support/TicketAttachmentList';
import { TicketConversationThread } from '@/components/support/TicketConversationThread';
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_META,
  TICKET_STATUS_META,
} from '@/components/support/ticketBadges';

export default function SuperAdminSupportTickets() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportTicketMessage[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [savingUpdate, setSavingUpdate] = useState(false);
  const [nextStatus, setNextStatus] = useState<string>('');
  const [nextPriority, setNextPriority] = useState<string>('');
  const [statusReason, setStatusReason] = useState('');
  const [resolutionSummary, setResolutionSummary] = useState('');

  const fetchTickets = useCallback(async () => {
    try {
      setLoading(true);
      const res = await supportTicketService.listAllSuperAdmin({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        priority: priorityFilter !== 'ALL' ? priorityFilter : undefined,
        category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
        search: search.trim() || undefined,
        page,
        limit: 25,
      });
      setTickets(res.data || []);
      setSummary(res.summary || {});
      setTotalPages(res.pagination?.totalPages || 1);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to fetch support queue.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, categoryFilter, search, page]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const openTicketDetail = useCallback(async (ticketId: string) => {
    try {
      setDetailLoading(true);
      const full = await supportTicketService.getDetailSuperAdmin(ticketId);
      setSelectedTicket(full);
      setMessages(full.messages || []);
      setNextStatus('');
      setNextPriority(full.priority);
      setStatusReason('');
      setResolutionSummary(full.resolution?.summary || '');
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to load ticket detail.'));
      setSelectedTicket(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Open deep-linked ticket from ?ticket=<id>
  useEffect(() => {
    const deepId = searchParams.get('ticket');
    if (deepId && (!selectedTicket || selectedTicket._id !== deepId)) {
      void openTicketDetail(deepId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Real-time refresh via Socket.IO
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let activeSocket: Socket | null = null;
    const onTicketUpdated = (payload: { ticketId?: string }) => {
      void fetchTickets();
      if (selectedTicket && payload?.ticketId === selectedTicket._id) {
        void openTicketDetail(selectedTicket._id);
      }
    };

    void getSocket()
      .then((socket) => {
        if (cancelled) return;
        activeSocket = socket;
        if (!socket.connected) socket.connect();
        socket.on('support-ticket-updated', onTicketUpdated);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      activeSocket?.off('support-ticket-updated', onTicketUpdated);
    };
  }, [user, selectedTicket, fetchTickets, openTicketDetail]);

  const handleCloseDetail = () => {
    setSelectedTicket(null);
    setMessages([]);
    if (searchParams.has('ticket')) {
      const next = new URLSearchParams(searchParams);
      next.delete('ticket');
      setSearchParams(next, { replace: true });
    }
  };

  const handleSaveTicketUpdate = async () => {
    if (!selectedTicket) return;
    const statusToSend = nextStatus && nextStatus !== selectedTicket.status ? (nextStatus as TicketStatus) : undefined;
    const priorityToSend = nextPriority && nextPriority !== selectedTicket.priority ? (nextPriority as TicketPriority) : undefined;
    const resSummaryToSend = resolutionSummary.trim() !== (selectedTicket.resolution?.summary || '').trim()
      ? resolutionSummary.trim()
      : undefined;

    if (!statusToSend && !priorityToSend && resSummaryToSend === undefined) {
      toast.info('Select a new status, priority, or resolution summary to save.');
      return;
    }

    try {
      setSavingUpdate(true);
      const res = await supportTicketService.updateTicketSuperAdmin(selectedTicket._id, {
        status: statusToSend,
        priority: priorityToSend,
        reason: statusReason.trim() || undefined,
        resolutionSummary: resSummaryToSend,
      });
      toast.success(res.message || 'Ticket updated.');
      setSelectedTicket((prev) => (prev ? { ...res.data, messages: prev.messages } : res.data));
      setNextStatus('');
      setNextPriority(res.data.priority);
      setStatusReason('');
      void fetchTickets();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to update ticket.'));
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleMessageSent = (msg: SupportTicketMessage, updatedStatus?: TicketStatus) => {
    setMessages((prev) => [...prev, msg]);
    setSelectedTicket((prev) =>
      prev
        ? {
            ...prev,
            status: updatedStatus || prev.status,
            messageCount: msg.isInternal ? prev.messageCount : (prev.messageCount || 0) + 1,
            lastMessageAt: msg.createdAt,
          }
        : prev
    );
    void fetchTickets();
  };

  const orgNameOf = (t: SupportTicket) =>
    typeof t.organizationId === 'object' && t.organizationId?.name
      ? t.organizationId.name
      : 'Organization';

  const creatorNameOf = (t: SupportTicket) =>
    typeof t.createdBy === 'object' && t.createdBy?.name
      ? t.createdBy.name
      : 'Hostel Admin';

  const categoryLabel = (cat: string) =>
    TICKET_CATEGORY_LABELS[cat as keyof typeof TICKET_CATEGORY_LABELS] || cat.replace(/_/g, ' ');

  const allowedNextStatuses = selectedTicket ? ALLOWED_TRANSITIONS[selectedTicket.status] || [] : [];

  return (
    <div className="space-y-5 pb-12">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Urgent Active', count: summary.URGENT_ACTIVE || 0, tone: 'text-red-400' },
          { label: 'Open', count: summary.OPEN || 0, tone: 'text-blue-400' },
          { label: 'In Progress', count: summary.IN_PROGRESS || 0, tone: 'text-amber-400' },
          { label: 'Waiting for Hostel', count: summary.WAITING_FOR_HOSTEL || 0, tone: 'text-purple-400' },
          { label: 'Resolved', count: summary.RESOLVED || 0, tone: 'text-emerald-400' },
        ].map((kpi) => (
          <Card key={kpi.label} className="bg-card border-border">
            <CardContent className="p-4">
              <p className="text-[11px] text-muted-foreground">{kpi.label}</p>
              <p className={`text-2xl font-bold mt-1 ${kpi.tone}`}>{kpi.count}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Queue Panel */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3 border-b border-border/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <LifeBuoy className="w-4 h-4 text-amber-400" />
            Platform Support Queue
          </CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchTickets()}
            className="h-9 text-xs self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Refresh Queue
          </Button>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ticket # or subject..."
                className="pl-9 h-9 text-xs"
              />
            </div>

            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                {TICKET_STATUSES.map((st) => (
                  <SelectItem key={st} value={st}>
                    {TICKET_STATUS_META[st].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={priorityFilter}
              onValueChange={(v) => {
                setPriorityFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Priorities</SelectItem>
                {TICKET_PRIORITIES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {TICKET_PRIORITY_META[p].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={categoryFilter}
              onValueChange={(v) => {
                setCategoryFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                {TICKET_CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {TICKET_CATEGORY_LABELS[cat]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
              Loading support tickets...
            </div>
          ) : tickets.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              No support tickets match the selected filters.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="space-y-3 lg:hidden">
                {tickets.map((t) => (
                  <div
                    key={t._id}
                    className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-amber-400">
                        {t.ticketNumber}
                      </span>
                      <TicketStatusBadge status={t.status} />
                    </div>
                    <p className="text-sm font-bold text-foreground">{t.subject}</p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <TicketPriorityBadge priority={t.priority} />
                      <span>{orgNameOf(t)}</span>
                      <span>•</span>
                      <span>{categoryLabel(t.category)}</span>
                      <span>•</span>
                      <span>{formatDateDMY(t.lastMessageAt || t.createdAt)}</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openTicketDetail(t._id)}
                      className="w-full h-9 text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                    >
                      Triage &amp; Respond
                    </Button>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Ticket #</th>
                      <th className="py-2.5 px-3 font-semibold">Organization / Branch</th>
                      <th className="py-2.5 px-3 font-semibold">Subject</th>
                      <th className="py-2.5 px-3 font-semibold">Category</th>
                      <th className="py-2.5 px-3 font-semibold">Priority</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold">Updated</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {tickets.map((t) => (
                      <tr key={t._id} className="hover:bg-secondary/20">
                        <td className="py-3 px-3 font-mono font-bold text-amber-400 whitespace-nowrap">
                          {t.ticketNumber}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-foreground">{orgNameOf(t)}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {t.hostelCode ? `Branch: ${t.hostelCode}` : creatorNameOf(t)}
                          </p>
                        </td>
                        <td className="py-3 px-3 max-w-xs">
                          <p className="font-semibold text-foreground truncate">{t.subject}</p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {t.messageCount || 0} public repl{t.messageCount === 1 ? 'y' : 'ies'}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                          {categoryLabel(t.category)}
                        </td>
                        <td className="py-3 px-3">
                          <TicketPriorityBadge priority={t.priority} />
                        </td>
                        <td className="py-3 px-3">
                          <TicketStatusBadge status={t.status} />
                        </td>
                        <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                          {formatDateDMY(t.lastMessageAt || t.createdAt)}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openTicketDetail(t._id)}
                            className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                          >
                            Manage
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-border text-xs">
                  <span className="text-muted-foreground">
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-8 text-xs"
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="h-8 text-xs"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Ticket Management & Thread Dialog */}
      <Dialog open={!!selectedTicket || detailLoading} onOpenChange={(open) => !open && handleCloseDetail()}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-4xl max-h-[92dvh] overflow-y-auto">
          {detailLoading && !selectedTicket ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
            </div>
          ) : selectedTicket ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-bold flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-amber-400">{selectedTicket.ticketNumber}</span>
                  <TicketStatusBadge status={selectedTicket.status} />
                  <TicketPriorityBadge priority={selectedTicket.priority} />
                </DialogTitle>
                <DialogDescription className="text-xs text-foreground font-semibold pt-1">
                  {selectedTicket.subject}
                </DialogDescription>
                <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>{orgNameOf(selectedTicket)}</span>
                  <span>•</span>
                  <span>{creatorNameOf(selectedTicket)}</span>
                  {selectedTicket.hostelCode && (
                    <>
                      <span>•</span>
                      <span>Branch: {selectedTicket.hostelCode}</span>
                    </>
                  )}
                  <span>•</span>
                  <span>{categoryLabel(selectedTicket.category)}</span>
                  <span>•</span>
                  <span>{formatDateTimeSafe(selectedTicket.createdAt, '')}</span>
                </p>
              </DialogHeader>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 py-2 text-xs">
                {/* Left 2 cols: Description + Conversation */}
                <div className="lg:col-span-2 space-y-4">
                  <div className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Original Report
                    </p>
                    <p className="text-foreground whitespace-pre-wrap leading-relaxed">
                      {selectedTicket.description}
                    </p>
                    <TicketAttachmentList
                      ticketId={selectedTicket._id}
                      attachments={selectedTicket.attachments}
                      isSuperAdmin={true}
                    />
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5" />
                      Conversation &amp; Internal Notes ({messages.length})
                    </h3>
                    <TicketConversationThread
                      ticketId={selectedTicket._id}
                      ticketStatus={selectedTicket.status}
                      messages={messages}
                      isSuperAdmin={true}
                      onMessageSent={handleMessageSent}
                    />
                  </div>
                </div>

                {/* Right col: Triage & Controls */}
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl border border-border bg-card space-y-3">
                    <p className="font-bold text-xs flex items-center gap-1.5">
                      <Settings2 className="w-4 h-4 text-amber-400" />
                      Ticket Controls
                    </p>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Transition Status</Label>
                      <Select
                        value={nextStatus || '__keep__'}
                        onValueChange={(v) => setNextStatus(v === '__keep__' ? '' : v)}
                        disabled={savingUpdate || allowedNextStatuses.length === 0}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Keep current" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__keep__">
                            Keep {TICKET_STATUS_META[selectedTicket.status]?.label || selectedTicket.status}
                          </SelectItem>
                          {allowedNextStatuses.map((st) => (
                            <SelectItem key={st} value={st}>
                              {TICKET_STATUS_META[st].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Priority</Label>
                      <Select
                        value={nextPriority}
                        onValueChange={setNextPriority}
                        disabled={savingUpdate}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TICKET_PRIORITIES.map((p) => (
                            <SelectItem key={p} value={p}>
                              {TICKET_PRIORITY_META[p].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Status Change Note (tenant-visible)</Label>
                      <Input
                        value={statusReason}
                        onChange={(e) => setStatusReason(e.target.value)}
                        placeholder="Optional update note..."
                        maxLength={1000}
                        className="h-9 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px]">Resolution Summary</Label>
                      <Textarea
                        rows={3}
                        value={resolutionSummary}
                        onChange={(e) => setResolutionSummary(e.target.value)}
                        placeholder="Document fix or guidance..."
                        maxLength={2000}
                        className="text-xs"
                      />
                    </div>

                    <Button
                      type="button"
                      onClick={handleSaveTicketUpdate}
                      disabled={savingUpdate}
                      className="w-full h-9 text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                    >
                      {savingUpdate && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                      Save Ticket Update
                    </Button>
                  </div>

                  {/* Timeline */}
                  {selectedTicket.statusHistory && selectedTicket.statusHistory.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Status History
                      </p>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {selectedTicket.statusHistory.map((h, i) => (
                          <div key={i} className="flex items-start gap-2 text-[11px] text-muted-foreground">
                            <Clock className="w-3 h-3 mt-0.5 shrink-0" />
                            <span>
                              {h.fromStatus ? `${h.fromStatus.replace(/_/g, ' ')} → ` : ''}
                              <strong className="text-foreground">{h.toStatus.replace(/_/g, ' ')}</strong>
                              {h.reason ? ` — ${h.reason}` : ''} [{h.actorName || h.actorRole},{' '}
                              {formatDateDMY(h.changedAt)}]
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={handleCloseDetail} className="text-xs">
                  Close
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
