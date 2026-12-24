import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import {
  CheckCircle2,
  Clock,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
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
import { useHostel } from '@/contexts/HostelContext';
import { useAuth } from '@/hooks/useAuth';
import { getSocket } from '@/lib/api';
import {
  SupportTicket,
  SupportTicketMessage,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TicketStatus,
  supportTicketService,
} from '@/services/api/supportTicket.service';
import { formatDateDMY, formatDateTimeSafe } from '@/utils/dateUtils';
import { getErrorMessage } from '@/utils/errorHandling';
import { TicketStatusBadge } from '@/components/support/TicketStatusBadge';
import { TicketPriorityBadge } from '@/components/support/TicketPriorityBadge';
import { TicketAttachmentList } from '@/components/support/TicketAttachmentList';
import { TicketConversationThread } from '@/components/support/TicketConversationThread';
import { CreateTicketDialog } from '@/components/support/CreateTicketDialog';
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_META,
  TICKET_STATUS_META,
} from '@/components/support/ticketBadges';

const REOPEN_WINDOW_DAYS = 14;
const MAX_TENANT_REOPENS = 2;

function isTicketReopenable(ticket: SupportTicket | null): boolean {
  if (!ticket || ticket.status !== 'RESOLVED') return false;
  if ((ticket.reopenCount || 0) >= MAX_TENANT_REOPENS) return false;
  const resolvedRaw = ticket.resolution?.resolvedAt || ticket.updatedAt;
  if (!resolvedRaw) return false;
  const ageMs = Date.now() - new Date(resolvedRaw).getTime();
  return !Number.isNaN(ageMs) && ageMs <= REOPEN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

export default function AdminSupportTickets() {
  const { currentBranch } = useHostel();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);

  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportTicketMessage[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  const fetchTickets = useCallback(async () => {
    try {
      setLoading(true);
      const res = await supportTicketService.getTickets({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        priority: priorityFilter !== 'ALL' ? priorityFilter : undefined,
        search: search.trim() || undefined,
        page,
        limit: 20,
      });
      setTickets(res.data || []);
      setSummary(res.summary || {});
      setTotalPages(res.pagination?.totalPages || 1);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to load support tickets.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, search, page]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const openTicketDetail = useCallback(async (ticketId: string) => {
    try {
      setDetailLoading(true);
      const full = await supportTicketService.getTicketById(ticketId);
      setSelectedTicket(full);
      setMessages(full.messages || []);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to load ticket details.'));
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

  const handleMessageSent = (msg: SupportTicketMessage, nextStatus?: TicketStatus) => {
    setMessages((prev) => [...prev, msg]);
    setSelectedTicket((prev) =>
      prev
        ? {
            ...prev,
            status: nextStatus || prev.status,
            messageCount: (prev.messageCount || 0) + 1,
            lastMessageAt: msg.createdAt,
          }
        : prev
    );
    void fetchTickets();
  };

  const handleReopenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    if (reopenReason.trim().length < 5) {
      toast.error('Please enter a reason (at least 5 characters) to reopen this ticket.');
      return;
    }

    try {
      setReopening(true);
      const res = await supportTicketService.reopenTicket(selectedTicket._id, reopenReason.trim());
      toast.success(res.message || 'Ticket reopened.');
      setReopenOpen(false);
      setReopenReason('');
      await openTicketDetail(selectedTicket._id);
      void fetchTickets();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to reopen ticket.'));
    } finally {
      setReopening(false);
    }
  };

  const activeCategoryLabel = (cat: string) =>
    TICKET_CATEGORY_LABELS[cat as keyof typeof TICKET_CATEGORY_LABELS] || cat.replace(/_/g, ' ');

  return (
    <div className="space-y-5 pb-12">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Open Tickets', count: summary.OPEN || 0, tone: 'text-blue-400' },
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

      {/* Main Ticket Panel */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3 border-b border-border/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <LifeBuoy className="w-4 h-4 text-primary" />
              Hostel Support Tickets
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Reach Hosteliq platform support for billing, onboarding, or technical help.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fetchTickets()}
              className="h-9 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              Refresh
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="h-9 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              New Ticket
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                <SelectValue placeholder="All Statuses" />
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
                <SelectValue placeholder="All Priorities" />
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
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              Loading support tickets...
            </div>
          ) : tickets.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed border-border rounded-xl">
              <LifeBuoy className="w-8 h-8 mx-auto text-muted-foreground/60" />
              <p className="text-sm font-semibold text-foreground">No support tickets found</p>
              <p className="text-xs text-muted-foreground">
                Create a new ticket whenever your hostel team needs assistance.
              </p>
              <Button size="sm" onClick={() => setCreateOpen(true)} className="mt-2 h-8 text-xs">
                <Plus className="w-3.5 h-3.5 mr-1.5" />
                Create Ticket
              </Button>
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
                      <span className="font-mono text-xs font-bold text-primary">
                        {t.ticketNumber}
                      </span>
                      <TicketStatusBadge status={t.status} />
                    </div>
                    <p className="text-sm font-bold text-foreground leading-snug">{t.subject}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <TicketPriorityBadge priority={t.priority} />
                      <span>{activeCategoryLabel(t.category)}</span>
                      <span>•</span>
                      <span>{formatDateDMY(t.lastMessageAt || t.createdAt)}</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openTicketDetail(t._id)}
                      className="w-full h-9 text-xs"
                    >
                      <MessageSquare className="w-3.5 h-3.5 mr-1.5" />
                      View Thread ({t.messageCount || 0})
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
                      <th className="py-2.5 px-3 font-semibold">Subject</th>
                      <th className="py-2.5 px-3 font-semibold">Category</th>
                      <th className="py-2.5 px-3 font-semibold">Priority</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold">Replies</th>
                      <th className="py-2.5 px-3 font-semibold">Updated</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {tickets.map((t) => (
                      <tr key={t._id} className="hover:bg-secondary/20">
                        <td className="py-3 px-3 font-mono font-bold text-primary whitespace-nowrap">
                          {t.ticketNumber}
                        </td>
                        <td className="py-3 px-3 max-w-xs">
                          <p className="font-semibold text-foreground truncate">{t.subject}</p>
                          {t.hostelCode && (
                            <p className="text-[11px] text-muted-foreground">Branch: {t.hostelCode}</p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                          {activeCategoryLabel(t.category)}
                        </td>
                        <td className="py-3 px-3">
                          <TicketPriorityBadge priority={t.priority} />
                        </td>
                        <td className="py-3 px-3">
                          <TicketStatusBadge status={t.status} />
                        </td>
                        <td className="py-3 px-3">{t.messageCount || 0}</td>
                        <td className="py-3 px-3 text-muted-foreground whitespace-nowrap">
                          {formatDateDMY(t.lastMessageAt || t.createdAt)}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openTicketDetail(t._id)}
                            className="h-8 text-xs"
                          >
                            Open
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

      {/* Create Ticket Dialog */}
      <CreateTicketDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        defaultHostelId={currentBranch?._id}
        onCreated={(created) => {
          void fetchTickets();
          void openTicketDetail(created._id);
        }}
      />

      {/* Ticket Detail & Conversation Dialog */}
      <Dialog open={!!selectedTicket || detailLoading} onOpenChange={(open) => !open && handleCloseDetail()}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-3xl max-h-[90dvh] overflow-y-auto">
          {detailLoading && !selectedTicket ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : selectedTicket ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-bold flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-primary">{selectedTicket.ticketNumber}</span>
                  <TicketStatusBadge status={selectedTicket.status} />
                  <TicketPriorityBadge priority={selectedTicket.priority} />
                </DialogTitle>
                <DialogDescription className="text-xs text-foreground font-semibold pt-1">
                  {selectedTicket.subject}
                </DialogDescription>
                <p className="text-[11px] text-muted-foreground">
                  {activeCategoryLabel(selectedTicket.category)}
                  {' • '}Created {formatDateTimeSafe(selectedTicket.createdAt, '')}
                  {selectedTicket.hostelCode ? ` • Branch: ${selectedTicket.hostelCode}` : ''}
                </p>
              </DialogHeader>

              <div className="space-y-4 py-2 text-xs">
                {/* Original description */}
                <div className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Issue Description
                  </p>
                  <p className="text-foreground whitespace-pre-wrap leading-relaxed">
                    {selectedTicket.description}
                  </p>
                  <TicketAttachmentList
                    ticketId={selectedTicket._id}
                    attachments={selectedTicket.attachments}
                    isSuperAdmin={false}
                  />
                </div>

                {/* Resolution banner */}
                {selectedTicket.resolution?.summary && (
                  <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-1">
                    <p className="font-bold text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Resolution Summary
                    </p>
                    <p className="text-foreground whitespace-pre-wrap">
                      {selectedTicket.resolution.summary}
                    </p>
                  </div>
                )}

                {/* Reopen banner for eligible RESOLVED tickets */}
                {isTicketReopenable(selectedTicket) && (
                  <div className="p-3 rounded-xl border border-blue-500/30 bg-blue-500/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span className="text-blue-200">
                      Issue not resolved? You can reopen this ticket ({selectedTicket.reopenCount || 0}/{MAX_TENANT_REOPENS} reopens used, within {REOPEN_WINDOW_DAYS} days).
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setReopenOpen(true)}
                      className="h-8 text-xs shrink-0 border-blue-500/40 text-blue-200 hover:bg-blue-500/20"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      Reopen Ticket
                    </Button>
                  </div>
                )}

                {/* Conversation Thread */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    Conversation ({messages.length})
                  </h3>
                  <TicketConversationThread
                    ticketId={selectedTicket._id}
                    ticketStatus={selectedTicket.status}
                    messages={messages}
                    isSuperAdmin={false}
                    onMessageSent={handleMessageSent}
                  />
                </div>

                {/* Status History */}
                {selectedTicket.statusHistory && selectedTicket.statusHistory.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-border/60">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Status Timeline
                    </p>
                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {selectedTicket.statusHistory.map((h, i) => (
                        <div key={i} className="flex items-start gap-2 text-[11px] text-muted-foreground">
                          <Clock className="w-3 h-3 mt-0.5 shrink-0" />
                          <span>
                            {h.fromStatus ? `${h.fromStatus.replace(/_/g, ' ')} → ` : ''}
                            <strong>{h.toStatus.replace(/_/g, ' ')}</strong>
                            {h.reason ? ` — ${h.reason}` : ''} [{h.actorName || h.actorRole},{' '}
                            {formatDateDMY(h.changedAt)}]
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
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

      {/* Reopen Ticket Reason Dialog */}
      <Dialog open={reopenOpen} onOpenChange={(open) => !reopening && setReopenOpen(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Reopen Support Ticket</DialogTitle>
            <DialogDescription className="text-xs">
              Tell us why this ticket needs further investigation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReopenSubmit} className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="reopen-reason" className="text-xs">
                Reason for reopening
              </Label>
              <Textarea
                id="reopen-reason"
                rows={3}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Explain what is still happening..."
                maxLength={1000}
                className="text-xs"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReopenOpen(false)}
                disabled={reopening}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={reopening} className="text-xs font-semibold">
                {reopening && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                Confirm Reopen
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
