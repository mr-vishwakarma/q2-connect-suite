import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'react-toastify';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Hand,
  Loader2,
  MapPin,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Search,
  User,
  Users,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/utils/errorHandling';
import { useDebounce } from '@/hooks/useDebounce';
import {
  communityIssuesService,
  getCategoryLabel,
  getStatusBadgeClasses,
  type CommunityIssue,
} from '@/services/api/communityIssues.service';

export interface CommunityIssuesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hostelKey?: string | null;
  initialIssueId?: string | null;
}

const STATUS_FILTERS: ReadonlyArray<{ value: 'all' | 'open' | 'in_progress' | 'resolved'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
];

export function CommunityIssuesModal({
  open,
  onOpenChange,
  hostelKey,
  initialIssueId = null,
}: CommunityIssuesModalProps) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 250);
  const [page, setPage] = useState(1);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(initialIssueId);

  useEffect(() => {
    if (open) {
      setSelectedIssueId(initialIssueId || null);
    }
  }, [open, initialIssueId]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, debouncedSearch]);

  const { data: listPayload, isLoading: isListLoading, isError: isListError, refetch: refetchList } = useQuery({
    queryKey: ['community-issues', hostelKey || 'default', statusFilter, debouncedSearch, page],
    queryFn: ({ signal }) =>
      communityIssuesService.list(
        {
          hostel: hostelKey || undefined,
          status: statusFilter,
          search: debouncedSearch.trim() || undefined,
          page,
          limit: 10,
        },
        signal
      ),
    enabled: open && !selectedIssueId,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });

  const {
    data: detailIssue,
    isLoading: isDetailLoading,
    isError: isDetailError,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['community-issue-detail', selectedIssueId],
    queryFn: ({ signal }) =>
      communityIssuesService.getDetail(selectedIssueId!, hostelKey || undefined, signal),
    enabled: open && Boolean(selectedIssueId),
    staleTime: 15 * 1000,
  });

  const invalidateAll = async (issueId?: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['community-issues-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['community-issues'] }),
      ...(issueId ? [queryClient.invalidateQueries({ queryKey: ['community-issue-detail', issueId] })] : []),
    ]);
  };

  const confirmMutation = useMutation({
    mutationFn: (id: string) => communityIssuesService.confirm(id, hostelKey),
    onSuccess: async (res, id) => {
      toast.success(res.alreadyConfirmed ? 'Already confirmed.' : 'Confirmation recorded! You will get updates.');
      await invalidateAll(id);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not confirm this issue.')),
  });

  const withdrawMutation = useMutation({
    mutationFn: (id: string) => communityIssuesService.withdraw(id, hostelKey),
    onSuccess: async (_res, id) => {
      toast.info('Your confirmation was withdrawn.');
      await invalidateAll(id);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not withdraw confirmation.')),
  });

  const isMutating = confirmMutation.isPending || withdrawMutation.isPending;

  const renderConfirmButton = (issue: CommunityIssue, compact = false) => {
    if (issue.status === 'resolved') return null;
    if (issue.isReporter) {
      return (
        <Badge variant="outline" className="text-[10px] border-primary/30 text-primary bg-primary/10 shrink-0">
          Reported by you
        </Badge>
      );
    }
    if (issue.hasConfirmed) {
      return (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isMutating}
          onClick={(e) => {
            e.stopPropagation();
            withdrawMutation.mutate(issue._id);
          }}
          className={cn(
            'border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 gap-1.5 shrink-0',
            compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs'
          )}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Confirmed • Withdraw
        </Button>
      );
    }
    return (
      <Button
        type="button"
        size="sm"
        disabled={isMutating}
        onClick={(e) => {
          e.stopPropagation();
          confirmMutation.mutate(issue._id);
        }}
        className={cn('gap-1.5 shrink-0', compact ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs')}
      >
        <Hand className="w-3.5 h-3.5" />
        I am facing the same issue
      </Button>
    );
  };

  const issues = listPayload?.data || [];
  const totalPages = listPayload?.totalPages || 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'p-0 gap-0 bg-card border-border flex flex-col overflow-hidden',
          'w-screen h-[100dvh] max-w-none rounded-none',
          'sm:w-[calc(100vw-2rem)] sm:max-w-3xl lg:max-w-4xl sm:h-auto sm:max-h-[88dvh] sm:rounded-2xl'
        )}
      >
        <DialogHeader className="p-4 sm:p-5 pr-12 border-b border-border flex flex-row items-center justify-between space-y-0 gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {selectedIssueId ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setSelectedIssueId(null)}
                aria-label="Back to issues list"
                className="h-8 w-8 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </Button>
            ) : (
              <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                <Megaphone className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <DialogTitle className="text-base sm:text-lg font-bold text-foreground truncate">
                {selectedIssueId ? 'Issue Details & Timeline' : 'Hostel Community Issues'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground truncate">
                {selectedIssueId
                  ? 'Live status updates from hostel administration'
                  : 'Discover shared issues in your hostel before filing a duplicate complaint.'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {!selectedIssueId && (
          <div className="px-4 sm:px-5 py-3 border-b border-border/60 flex flex-col sm:flex-row gap-2 sm:items-center justify-between shrink-0 bg-secondary/10">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter community issues by status">
              {STATUS_FILTERS.map((f) => (
                <Button
                  key={f.value}
                  type="button"
                  size="sm"
                  role="tab"
                  aria-selected={statusFilter === f.value}
                  variant={statusFilter === f.value ? 'default' : 'outline'}
                  onClick={() => setStatusFilter(f.value)}
                  className="h-7 px-3 text-xs rounded-full"
                >
                  {f.label}
                </Button>
              ))}
            </div>
            <div className="relative sm:w-56">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search hostel issues..."
                className="pl-8 h-8 text-xs bg-secondary border-border"
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {selectedIssueId ? (
            isDetailLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-44 rounded-xl" />
              </div>
            ) : isDetailError || !detailIssue ? (
              <div className="py-12 text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
                <p className="text-sm text-destructive">Could not load issue details.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => refetchDetail()} className="gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-secondary/25 border border-border space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {getCategoryLabel(detailIssue.category)}
                        </Badge>
                        <Badge variant="outline" className={cn('text-[10px]', getStatusBadgeClasses(detailIssue.status))}>
                          {detailIssue.statusLabel}
                        </Badge>
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-foreground">{detailIssue.title}</h3>
                    </div>
                    {renderConfirmButton(detailIssue)}
                  </div>

                  <p className="text-sm text-foreground/90 whitespace-pre-wrap">{detailIssue.description}</p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground pt-2 border-t border-border/50">
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3.5 h-3.5" />
                      {detailIssue.reporterDisplayName}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {format(new Date(detailIssue.createdAt), 'MMM d, yyyy · h:mm a')}
                    </span>
                    {detailIssue.affectedLocation && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {detailIssue.affectedLocation}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                      <Users className="w-3.5 h-3.5 text-primary" />
                      {detailIssue.affectedResidentCount} {detailIssue.affectedResidentCount === 1 ? 'resident affected' : 'residents affected'}
                    </span>
                  </div>
                </div>

                {/* Transparent Communication Timeline */}
                <div className="p-4 rounded-2xl bg-card border border-border space-y-3">
                  <h4 className="text-sm font-bold text-foreground">Status Timeline</h4>
                  <ol className="space-y-3 relative pl-6 border-l-2 border-border/70 ml-2">
                    {(detailIssue.timeline || []).map((step) => (
                      <li key={step.key} className="relative">
                        <span
                          className={cn(
                            'absolute -left-[31px] top-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center',
                            step.status === 'completed' && 'bg-emerald-500 border-emerald-500',
                            step.status === 'active' && 'bg-amber-400 border-amber-400 ring-4 ring-amber-400/20',
                            step.status === 'pending' && 'bg-card border-muted-foreground/40'
                          )}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <p className={cn('text-xs sm:text-sm font-semibold', step.status === 'pending' ? 'text-muted-foreground' : 'text-foreground')}>
                            {step.title}
                          </p>
                          <span className="text-[10px] text-muted-foreground">
                            {step.timestamp
                              ? format(new Date(step.timestamp), 'MMM d, h:mm a')
                              : 'Pending'}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* Administration Updates */}
                <div className="p-4 rounded-2xl bg-card border border-border space-y-2.5">
                  <h4 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-primary" />
                    Administration Updates
                  </h4>
                  {(detailIssue.adminUpdates || []).length > 0 ? (
                    <div className="space-y-2">
                      {(detailIssue.adminUpdates || []).map((u, idx) => (
                        <div key={u._id || idx} className="p-3 rounded-xl bg-secondary/30 border border-border/50 space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="font-semibold text-primary">{u.authorLabel}</span>
                            <span>{format(new Date(u.createdAt), 'MMM d, yyyy · h:mm a')}</span>
                          </div>
                          <p className="text-xs sm:text-sm text-foreground">{u.message}</p>
                        </div>
                      ))}
                    </div>
                  ) : detailIssue.latestAdminUpdate ? (
                    <p className="text-xs sm:text-sm text-foreground bg-secondary/30 rounded-xl p-3 border border-border/50">
                      {detailIssue.latestAdminUpdate}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">No administration updates posted yet.</p>
                  )}
                </div>

                {/* Full Status History */}
                {(detailIssue.statusHistory || []).length > 0 && (
                  <div className="p-4 rounded-2xl bg-card border border-border space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Audit History
                    </h4>
                    <div className="space-y-1.5">
                      {(detailIssue.statusHistory || []).map((h, i) => (
                        <div key={h._id || i} className="flex flex-wrap items-center justify-between gap-2 text-xs py-1.5 border-b border-border/40 last:border-b-0">
                          <div className="min-w-0">
                            <span className="font-semibold text-foreground">{h.newStatusLabel}</span>
                            <span className="text-muted-foreground"> · {h.updatedByLabel}</span>
                            {h.note && <p className="text-[11px] text-muted-foreground">{h.note}</p>}
                          </div>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {format(new Date(h.updatedAt), 'MMM d, h:mm a')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          ) : isListLoading && !listPayload ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((k) => <Skeleton key={k} className="h-28 rounded-xl" />)}
            </div>
          ) : isListError ? (
            <div className="py-12 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
              <p className="text-sm text-destructive">Failed to load community issues.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => refetchList()} className="gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </Button>
            </div>
          ) : issues.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <Megaphone className="w-10 h-10 text-muted-foreground/60 mx-auto" />
              <p className="text-sm font-semibold text-foreground">No community issues found</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Published shared issues for your hostel will appear here. Personal complaints remain private.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {issues.map((issue) => (
                <div
                  key={issue._id}
                  onClick={() => setSelectedIssueId(issue._id)}
                  className="p-3.5 sm:p-4 rounded-2xl bg-secondary/20 hover:bg-secondary/40 border border-border hover:border-primary/40 transition-all cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {getCategoryLabel(issue.category)}
                        </Badge>
                        <Badge variant="outline" className={cn('text-[10px]', getStatusBadgeClasses(issue.status))}>
                          {issue.statusLabel}
                        </Badge>
                        {issue.affectedLocation && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                            <MapPin className="w-3 h-3" />
                            {issue.affectedLocation}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm sm:text-base font-bold text-foreground truncate">{issue.title}</h4>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-foreground bg-card border border-border px-2 py-1 rounded-lg shrink-0">
                      <Users className="w-3.5 h-3.5 text-primary" />
                      {issue.affectedResidentCount}
                    </span>
                  </div>

                  <p className="text-xs text-muted-foreground line-clamp-2">{issue.description}</p>

                  {issue.latestAdminUpdate && (
                    <div className="p-2 rounded-lg bg-background/60 border border-border/50 text-[11px] text-foreground/90 flex items-start gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                      <span className="line-clamp-2">
                        <strong className="text-primary">Admin Update:</strong> {issue.latestAdminUpdate}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/40">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] sm:text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {issue.reporterDisplayName}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {format(new Date(issue.createdAt), 'MMM d, yyyy · h:mm a')}
                      </span>
                    </div>
                    {renderConfirmButton(issue, true)}
                  </div>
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
          )}
        </div>

        {isMutating && (
          <div className="sr-only" aria-live="polite">
            <Loader2 /> Updating confirmation status
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
