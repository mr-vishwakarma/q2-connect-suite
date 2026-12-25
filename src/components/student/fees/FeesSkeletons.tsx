import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Geometry-matched loading skeletons for the Student My Fees page.
 * Preserves final responsive layout dimensions to minimize CLS.
 */

export function SummaryCardsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading fee summary"
      className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 lg:gap-4"
    >
      {[0, 1, 2].map((idx) => (
        <Card key={idx} className="border-border bg-card/80 rounded-xl">
          <CardContent className="p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <Skeleton className="h-3.5 w-24 bg-white/10 motion-reduce:animate-none" />
              <Skeleton className="h-7 w-7 rounded-lg bg-white/10 shrink-0 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-7 w-28 bg-white/10 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-20 bg-white/10 motion-reduce:animate-none" />
          </CardContent>
        </Card>
      ))}
      <Card className="border-teal-500/20 bg-card/80 rounded-xl">
        <CardContent className="p-3.5 sm:p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="h-3.5 w-24 bg-white/10 motion-reduce:animate-none" />
            <Skeleton className="h-7 w-7 rounded-lg bg-teal-500/15 shrink-0 motion-reduce:animate-none" />
          </div>
          <div className="space-y-1.5 pt-0.5">
            <Skeleton className="h-4 w-full bg-white/10 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-full bg-white/10 motion-reduce:animate-none" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function CurrentMonthFeeSkeleton() {
  return (
    <Card
      role="status"
      aria-label="Loading current monthly invoice"
      className="border-border bg-card/80 rounded-xl"
    >
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-5 w-36 bg-white/10 motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-28 bg-white/10 motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-6 w-24 rounded-full bg-white/10 motion-reduce:animate-none" />
        </div>
        <div className="rounded-lg bg-secondary/40 border border-border/70 p-3.5 space-y-2.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4">
              <Skeleton className="h-3.5 w-28 bg-white/10 motion-reduce:animate-none" />
              <Skeleton className="h-3.5 w-16 bg-white/10 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <Skeleton className="h-11 w-full sm:flex-1 rounded-lg bg-white/10 motion-reduce:animate-none" />
          <Skeleton className="h-11 w-full sm:flex-1 rounded-lg bg-primary/25 motion-reduce:animate-none" />
        </div>
      </CardContent>
    </Card>
  );
}

export function InvoiceListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading invoice history" className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-border bg-secondary/25 p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-32 bg-white/10 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-24 bg-white/10 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full bg-white/10 motion-reduce:animate-none" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3.5 w-36 bg-white/10 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-16 bg-white/10 motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SecurityDepositSkeleton() {
  return (
    <Card
      role="status"
      aria-label="Loading security deposit"
      className="border-border bg-card/80 rounded-xl"
    >
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4">
              <Skeleton className="h-3.5 w-28 bg-white/10 motion-reduce:animate-none" />
              <Skeleton className="h-3.5 w-20 bg-white/10 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
        <Skeleton className="h-2.5 w-full rounded-full bg-white/10 motion-reduce:animate-none" />
        <Skeleton className="h-11 w-full rounded-lg bg-white/10 motion-reduce:animate-none" />
      </CardContent>
    </Card>
  );
}
