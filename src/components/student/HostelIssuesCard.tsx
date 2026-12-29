import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Megaphone,
  RefreshCw,
  Users,
  ArrowRight,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import {
  communityIssuesService,
  getCategoryLabel,
  getStatusBadgeClasses,
} from '@/services/api/communityIssues.service';
import { useCommunityIssuesSocket } from '@/hooks/useCommunityIssuesSocket';

export interface HostelIssuesCardProps {
  hostelKey?: string | null;
  enabled?: boolean;
  onOpenBoard: (issueId?: string) => void;
}

export function HostelIssuesCard({
  hostelKey,
  enabled = true,
  onOpenBoard,
}: HostelIssuesCardProps) {
  useCommunityIssuesSocket(hostelKey, enabled);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['community-issues-summary', hostelKey || 'default'],
    queryFn: ({ signal }) =>
      communityIssuesService.getSummary(hostelKey ? { hostel: hostelKey } : undefined, signal),
    enabled,
    staleTime: 60 * 1000,
    retry: 1,
  });

  if (isLoading && !data) {
    return (
      <Card className="bg-card border-border shadow-card">
        <CardHeader className="p-4 pb-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-56 mt-1" />
        </CardHeader>
        <CardContent className="p-4 pt-2 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
            <Skeleton className="h-14 rounded-xl" />
          </div>
          <Skeleton className="h-12 rounded-xl" />
        </CardContent>
      </Card>
    );
  }

  if (isError) {
    return (
      <Card className="bg-card border-destructive/30 shadow-card">
        <CardContent className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-destructive min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">Could not load Hostel Issues right now.</span>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => refetch()} className="h-7 px-2.5 text-xs gap-1 shrink-0">
            <RefreshCw className="w-3 h-3" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const activeCount = data?.activeCount ?? 0;
  const inProgressCount = data?.inProgressCount ?? 0;
  const resolvedRecentCount = data?.resolvedRecentCount ?? 0;
  const preview = data?.preview ?? [];

  return (
    <Card
      onClick={() => onOpenBoard()}
      aria-label="Hostel Issues"
      className="bg-card border-border hover:border-primary/40 shadow-card transition-all cursor-pointer group"
      data-testid="hostel-issues-card"
    >
      <CardHeader className="p-3.5 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
            <Megaphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-sm sm:text-base font-bold text-foreground truncate">
              Hostel Issues
            </CardTitle>
            <CardDescription className="text-[11px] text-muted-foreground truncate">
              Shared issues &amp; live updates in your hostel
            </CardDescription>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onOpenBoard();
          }}
          className="h-8 px-2.5 text-xs font-semibold text-primary hover:text-primary hover:bg-primary/10 shrink-0 gap-1"
        >
          View All
          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </Button>
      </CardHeader>

      <CardContent className="p-3.5 sm:p-4 pt-1 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-secondary/40 border border-border/50 p-2 text-center">
            <p className="text-lg sm:text-xl font-extrabold text-primary leading-tight">{activeCount}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5 truncate">Active</p>
          </div>
          <div className="rounded-xl bg-secondary/40 border border-border/50 p-2 text-center">
            <p className="text-lg sm:text-xl font-extrabold text-amber-400 leading-tight flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 hidden sm:inline" />
              {inProgressCount}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5 truncate">In Progress</p>
          </div>
          <div className="rounded-xl bg-secondary/40 border border-border/50 p-2 text-center">
            <p className="text-lg sm:text-xl font-extrabold text-emerald-400 leading-tight flex items-center justify-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 hidden sm:inline" />
              {resolvedRecentCount}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5 truncate">Resolved</p>
          </div>
        </div>

        {preview.length > 0 ? (
          <div className="space-y-1.5">
            {preview.slice(0, 2).map((issue) => (
              <div
                key={issue._id}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenBoard(issue._id);
                }}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-secondary/30 hover:bg-secondary/60 border border-border/40 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground truncate">{issue.title}</p>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
                    <span>{getCategoryLabel(issue.category)}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Users className="w-3 h-3" />
                      {issue.affectedResidentCount}
                    </span>
                  </div>
                </div>
                <Badge
                  variant="outline"
                  className={cn('text-[10px] shrink-0', getStatusBadgeClasses(issue.status))}
                >
                  {issue.statusLabel}
                </Badge>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-secondary/20 border border-dashed border-border/60 py-3 px-3 text-center">
            <p className="text-xs font-medium text-foreground">No active community issues</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              Tap to view recently resolved updates or browse the hostel board.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
