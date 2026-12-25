import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface HostelBrandLogoProps {
  logo?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<HostelBrandLogoProps['size']>, string> = {
  sm: 'w-9 h-9 rounded-lg',
  md: 'w-12 h-12 rounded-xl',
  lg: 'w-16 h-16 rounded-2xl',
  xl: 'w-20 h-20 sm:w-24 sm:h-24 rounded-2xl',
};

const ICON_SIZES: Record<NonNullable<HostelBrandLogoProps['size']>, string> = {
  sm: 'w-4 h-4',
  md: 'w-6 h-6',
  lg: 'w-7 h-7',
  xl: 'w-9 h-9',
};

export function HostelBrandLogo({
  logo,
  name,
  size = 'md',
  className,
}: HostelBrandLogoProps) {
  const [erroredSrc, setErroredSrc] = useState<string | null>(null);
  const showImage = Boolean(logo && logo !== erroredSrc);

  return (
    <div
      className={cn(
        'shrink-0 overflow-hidden border border-border/80 bg-white flex items-center justify-center shadow-sm',
        SIZE_CLASSES[size],
        !showImage && 'bg-primary/15 border-primary/30 text-purple-300',
        className
      )}
    >
      {showImage ? (
        <img
          src={logo!}
          alt={`${name} logo`}
          loading="eager"
          decoding="async"
          onError={() => setErroredSrc(logo || null)}
          className="w-full h-full object-contain p-1"
        />
      ) : (
        <Building2 className={ICON_SIZES[size]} aria-hidden="true" />
      )}
    </div>
  );
}
