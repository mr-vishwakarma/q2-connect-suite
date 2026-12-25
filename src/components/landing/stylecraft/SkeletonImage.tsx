import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export interface SkeletonImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  /** Surface tone matching the section background behind the asset. */
  tone?: 'light' | 'dark';
  /** Optional class override for the outer wrapper or placeholder shape. */
  skeletonClassName?: string;
}

/**
 * Lightweight image loader with a zero-CLS Skeleton placeholder.
 * - Immediately displays already-cached images without flashing a skeleton.
 * - For uncached lazy assets, pulses a matching Skeleton behind the `<img>`
 *   and fades smoothly once `onLoad` (or `onError`) fires.
 * - Respects `prefers-reduced-motion: reduce`.
 */
export function SkeletonImage({
  className,
  skeletonClassName,
  tone = 'light',
  src,
  onLoad,
  onError,
  alt,
  ...rest
}: SkeletonImageProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  const isLoaded = loadedSrc === src;

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && src) {
      setLoadedSrc(src);
    }
  }, [src]);

  return (
    <span className="relative inline-flex items-center justify-center w-full h-full">
      {!isLoaded && (
        <Skeleton
          aria-hidden="true"
          className={cn(
            'absolute inset-2 rounded-2xl pointer-events-none motion-reduce:animate-none',
            tone === 'dark' ? 'bg-white/10' : 'bg-slate-900/10',
            skeletonClassName
          )}
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={(e) => {
          if (src) setLoadedSrc(src);
          onLoad?.(e);
        }}
        onError={(e) => {
          if (src) setLoadedSrc(src);
          onError?.(e);
        }}
        className={cn(
          className,
          'transition-opacity duration-300 motion-reduce:transition-none',
          isLoaded ? 'opacity-100' : 'opacity-0'
        )}
        {...rest}
      />
    </span>
  );
}
