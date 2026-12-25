import { Skeleton } from '@/components/ui/skeleton';

/**
 * Geometry-matched, zero-CLS Suspense skeleton fallbacks for below-the-fold
 * Hosteliq landing sections (Stages 2–7), reusing `@/components/ui/skeleton`.
 * Hero (Stage 1) stays eager with no skeleton splash delay.
 */

export function DashboardShowcaseSkeleton() {
  return (
    <section
      role="status"
      aria-label="Loading dashboard showcase"
      className="w-full min-h-[560px] sm:min-h-[620px] bg-transparent py-10 sm:py-14 lg:py-16 px-4 sm:px-6 lg:px-10"
    >
      <div className="max-w-5xl mx-auto">
        <div className="relative mx-auto max-w-[780px] px-2 py-4 sm:px-10 sm:py-8 lg:px-12 lg:py-8">
          <div className="hidden sm:block pointer-events-none" aria-hidden="true">
            <Skeleton className="absolute top-2 left-0 w-16 h-16 md:w-20 md:h-20 rounded-2xl bg-slate-900/10 motion-reduce:animate-none" />
            <Skeleton className="absolute -top-2 right-2 w-16 h-16 md:w-20 md:h-20 rounded-2xl bg-slate-900/10 motion-reduce:animate-none" />
            <Skeleton className="absolute bottom-14 -left-2 w-14 h-14 md:w-18 md:h-18 rounded-2xl bg-slate-900/10 motion-reduce:animate-none" />
            <Skeleton className="absolute bottom-2 right-1 w-16 h-16 md:w-20 md:h-20 rounded-full bg-slate-900/10 motion-reduce:animate-none" />
          </div>

          <div className="rounded-[26px] sm:rounded-[34px] bg-[#CFA8FF]/35 p-3 sm:p-5">
            <div className="max-w-[660px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-start">
              <div className="rounded-2xl bg-[#0B0D12]/90 border border-white/10 p-4 space-y-4 lg:mt-6">
                <Skeleton className="h-7 w-52 rounded-full bg-white/10 motion-reduce:animate-none" />
                <div className="grid grid-cols-3 gap-2.5">
                  <Skeleton className="h-16 rounded-xl bg-white/10 motion-reduce:animate-none" />
                  <Skeleton className="h-16 rounded-xl bg-white/10 motion-reduce:animate-none" />
                  <Skeleton className="h-16 rounded-xl bg-white/10 motion-reduce:animate-none" />
                </div>
                <Skeleton className="h-14 rounded-xl bg-white/10 motion-reduce:animate-none" />
                <Skeleton className="h-24 rounded-xl bg-white/10 motion-reduce:animate-none" />
              </div>

              <div className="rounded-2xl bg-[#0B0D12]/90 border border-white/10 p-4 space-y-4 lg:mb-6 lg:-mt-3">
                <Skeleton className="h-6 w-48 rounded-full bg-white/10 motion-reduce:animate-none" />
                <div className="flex items-center gap-4">
                  <Skeleton className="w-24 h-24 rounded-full bg-white/10 shrink-0 motion-reduce:animate-none" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3 w-full rounded bg-white/10 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-5/6 rounded bg-white/10 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-4/6 rounded bg-white/10 motion-reduce:animate-none" />
                  </div>
                </div>
                <Skeleton className="h-20 rounded-xl bg-white/10 motion-reduce:animate-none" />
                <Skeleton className="h-20 rounded-xl bg-white/10 motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-xl mx-auto mt-6 sm:mt-8 flex flex-col items-center space-y-3">
          <Skeleton className="h-9 sm:h-11 w-72 sm:w-96 rounded-xl bg-slate-900/10 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-full max-w-md rounded bg-slate-900/10 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-3/4 max-w-sm rounded bg-slate-900/10 motion-reduce:animate-none" />
        </div>
      </div>
    </section>
  );
}

export function FeaturePillarsSkeleton() {
  const tints = ['bg-[#D3FC38]/35', 'bg-[#3D7EF6]/25', 'bg-[#FF986D]/30', 'bg-white/90'];

  return (
    <section
      role="status"
      aria-label="Loading platform features"
      className="w-full min-h-[520px] sm:min-h-[560px] bg-transparent py-12 sm:py-16 lg:py-20 px-3 sm:px-6 lg:px-10"
    >
      <div className="max-w-[1120px] mx-auto">
        <div className="max-w-xl mb-7 sm:mb-9 space-y-3">
          <Skeleton className="h-9 sm:h-11 w-64 sm:w-80 rounded-xl bg-slate-900/10 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-full max-w-md rounded bg-slate-900/10 motion-reduce:animate-none" />
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {tints.map((tint, i) => (
            <div
              key={i}
              className={`rounded-2xl p-3 sm:p-4 flex flex-col justify-between min-h-[290px] sm:min-h-[340px] border border-slate-900/5 ${tint}`}
            >
              <div className="flex items-center justify-center py-4">
                <Skeleton className="w-24 h-24 sm:w-32 sm:h-32 rounded-full bg-slate-900/10 motion-reduce:animate-none" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-6 w-3/4 rounded bg-slate-900/12 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-full rounded bg-slate-900/10 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-5/6 rounded bg-slate-900/10 motion-reduce:animate-none" />
                <Skeleton className="h-8 w-28 rounded-full bg-slate-900/15 mt-2 motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SecurityObsessedSkeleton() {
  return (
    <section
      role="status"
      aria-label="Loading security features"
      className="w-full min-h-[500px] sm:min-h-[560px] bg-transparent border-t border-slate-900/10 py-12 sm:py-16 lg:py-20 px-4 sm:px-6 lg:px-10"
    >
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-6">
          <div className="max-w-xl space-y-3 flex-1">
            <Skeleton className="h-9 sm:h-11 w-64 sm:w-80 rounded-xl bg-slate-900/10 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-full max-w-md rounded bg-slate-900/10 motion-reduce:animate-none" />
          </div>
          <Skeleton className="w-40 h-40 sm:w-48 sm:h-48 rounded-full bg-slate-900/10 self-center sm:self-end shrink-0 motion-reduce:animate-none" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl bg-white/85 border border-slate-200/80 p-5 space-y-3"
            >
              <Skeleton className="w-8 h-8 rounded-lg bg-slate-900/12 motion-reduce:animate-none" />
              <Skeleton className="h-5 w-40 rounded bg-slate-900/10 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-full rounded bg-slate-900/10 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-4/5 rounded bg-slate-900/10 motion-reduce:animate-none" />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap lg:flex-nowrap justify-center gap-2.5 sm:gap-3 mt-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton
              key={i}
              className="h-16 w-[calc(50%-5px)] sm:w-[calc(33.333%-8px)] lg:flex-1 rounded-xl bg-white/80 border border-slate-200/70 motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
    </section>
  );
}

export function MobileAppShowcaseSkeleton() {
  return (
    <section
      role="status"
      aria-label="Loading mobile portal preview"
      className="w-full min-h-[680px] sm:min-h-[760px] bg-[#080C12] py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10"
    >
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
        <div className="lg:col-span-5 space-y-6">
          <Skeleton className="h-7 w-52 rounded-full bg-white/10 motion-reduce:animate-none" />
          <div className="space-y-3">
            <Skeleton className="h-10 sm:h-12 w-full max-w-sm rounded-xl bg-white/10 motion-reduce:animate-none" />
            <Skeleton className="h-10 sm:h-12 w-3/4 max-w-xs rounded-xl bg-white/10 motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-4 w-full max-w-md rounded bg-white/10 motion-reduce:animate-none" />
          <Skeleton className="h-24 w-full max-w-xs rounded-2xl bg-[#FF986D]/25 motion-reduce:animate-none" />
          <div className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-800/80 max-w-md">
            <Skeleton className="h-12 rounded-lg bg-white/10 motion-reduce:animate-none" />
            <Skeleton className="h-12 rounded-lg bg-white/10 motion-reduce:animate-none" />
            <Skeleton className="h-12 rounded-lg bg-white/10 motion-reduce:animate-none" />
          </div>
        </div>

        <div className="lg:col-span-7 flex items-center justify-center lg:justify-end gap-4">
          <Skeleton className="hidden sm:block w-40 h-40 lg:w-52 lg:h-52 rounded-3xl bg-white/10 shrink-0 motion-reduce:animate-none" />
          <div className="w-full max-w-[330px] sm:max-w-[348px] rounded-[36px] border-[6px] border-slate-800/90 bg-[#0D1117] p-4 space-y-4">
            <Skeleton className="h-5 w-full rounded-full bg-white/10 motion-reduce:animate-none" />
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-16 rounded-xl bg-white/10 motion-reduce:animate-none" />
              <Skeleton className="h-16 rounded-xl bg-white/10 motion-reduce:animate-none" />
              <Skeleton className="h-16 rounded-xl bg-white/10 motion-reduce:animate-none" />
              <Skeleton className="h-16 rounded-xl bg-white/10 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-44 rounded-2xl bg-white/10 motion-reduce:animate-none" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function ConnectCtaSkeleton() {
  return (
    <section
      role="status"
      aria-label="Loading call to action"
      className="w-full min-h-[340px] sm:min-h-[380px] bg-white py-16 sm:py-24 px-4 sm:px-6 lg:px-10 border-t border-slate-100"
    >
      <div className="max-w-5xl mx-auto rounded-3xl bg-slate-950 px-6 sm:px-12 py-12 sm:py-16 flex flex-col items-center space-y-4">
        <Skeleton className="h-9 sm:h-11 w-64 sm:w-96 rounded-xl bg-white/12 motion-reduce:animate-none" />
        <Skeleton className="h-4 w-56 sm:w-80 rounded bg-white/10 motion-reduce:animate-none" />
        <Skeleton className="h-11 w-44 rounded-full bg-[#E8503A]/45 mt-2 motion-reduce:animate-none" />
      </div>
    </section>
  );
}

export function LandingFooterSkeleton() {
  return (
    <footer
      role="status"
      aria-label="Loading footer"
      className="w-full min-h-[280px] sm:min-h-[320px] bg-white border-t border-slate-200/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16 space-y-8">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-8">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-2.5">
              <Skeleton className="h-4 w-20 rounded bg-slate-200 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-28 rounded bg-slate-100 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-24 rounded bg-slate-100 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-20 rounded bg-slate-100 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
        <div className="border-t border-slate-200/80 pt-6 flex items-center justify-between">
          <Skeleton className="h-3 w-44 rounded bg-slate-100 motion-reduce:animate-none" />
          <Skeleton className="h-3 w-36 rounded bg-slate-100 motion-reduce:animate-none" />
        </div>
      </div>
    </footer>
  );
}
