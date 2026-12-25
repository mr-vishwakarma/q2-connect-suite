import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Globe, Loader2, ShieldAlert, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  publicIdentityService,
  type SlugAvailabilityStatus,
  type SlugCheckResult,
} from '@/services/api/publicIdentity.service';
import {
  PUBLIC_HOSTEL_BASE_URL,
  normalizeSlugInput,
  suggestShortSlug,
} from '@/utils/hostelSlug';

export interface HostelSlugFieldProps {
  id?: string;
  label?: string;
  value: string;
  hostelName: string;
  city?: string;
  excludeOrgId?: string;
  onChange: (slug: string) => void;
  onStatusChange?: (status: SlugAvailabilityStatus | 'CHECKING') => void;
  onUserEdit?: () => void;
}

export function HostelSlugField({
  id = 'slug',
  label = 'Hostel Public URL / Short Slug',
  value,
  hostelName,
  city,
  excludeOrgId,
  onChange,
  onStatusChange,
  onUserEdit,
}: HostelSlugFieldProps) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<SlugCheckResult | null>(null);

  useEffect(() => {
    const clean = value.trim().toLowerCase();
    if (!clean) {
      setResult(null);
      onStatusChange?.('INVALID');
      return;
    }

    let cancelled = false;
    setChecking(true);
    onStatusChange?.('CHECKING');

    const timer = window.setTimeout(async () => {
      try {
        const res = await publicIdentityService.checkSlugAvailability({
          slug: clean,
          name: hostelName,
          city,
          excludeOrgId,
        });
        if (!cancelled) {
          setResult(res);
          onStatusChange?.(res.status);
        }
      } catch {
        if (!cancelled) {
          setResult(null);
          onStatusChange?.('INVALID');
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, hostelName, city, excludeOrgId, onStatusChange]);

  const handleSuggest = () => {
    const suggested = suggestShortSlug(hostelName);
    if (suggested) {
      onUserEdit?.();
      onChange(suggested);
    }
  };

  const previewSlug = normalizeSlugInput(value) || 'yourhostel';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-semibold">
          {label} <span className="text-red-400">*</span>
        </Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleSuggest}
          disabled={!hostelName.trim()}
          className="h-6 px-2 text-[11px] text-purple-300 hover:text-purple-200 gap-1"
        >
          <Sparkles className="w-3 h-3" aria-hidden="true" />
          <span>Suggest short slug</span>
        </Button>
      </div>

      <div className="relative">
        <Input
          id={id}
          placeholder="e.g., indeyes"
          value={value}
          onChange={(e) => {
            onUserEdit?.();
            onChange(e.target.value.toLowerCase().replace(/\s+/g, '-'));
          }}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="font-mono text-sm pr-9"
        />
        {checking && (
          <Loader2
            className="w-4 h-4 text-muted-foreground animate-spin absolute right-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
        )}
      </div>

      {/* Live Public URL Preview */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/45 border border-border/70 px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Globe className="w-3.5 h-3.5 text-purple-300 shrink-0" aria-hidden="true" />
          <span className="text-muted-foreground font-mono truncate">
            {PUBLIC_HOSTEL_BASE_URL}/
            <strong className="text-foreground font-semibold">{previewSlug}</strong>
          </span>
        </span>

        {!checking && result && (
          <span
            className={
              result.status === 'AVAILABLE'
                ? 'inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 shrink-0'
                : result.status === 'RESERVED'
                  ? 'inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 shrink-0'
                  : 'inline-flex items-center gap-1 text-[11px] font-semibold text-red-400 shrink-0'
            }
          >
            {result.status === 'AVAILABLE' && <CheckCircle2 className="w-3.5 h-3.5" />}
            {result.status === 'RESERVED' && <ShieldAlert className="w-3.5 h-3.5" />}
            {(result.status === 'TAKEN' || result.status === 'INVALID') && (
              <AlertCircle className="w-3.5 h-3.5" />
            )}
            <span>
              {result.status === 'AVAILABLE'
                ? 'Available'
                : result.status === 'TAKEN'
                  ? 'Already in use'
                  : result.status === 'RESERVED'
                    ? 'Reserved system URL'
                    : 'Invalid format'}
            </span>
          </span>
        )}
      </div>

      {!checking && result && result.status !== 'AVAILABLE' && (
        <div className="space-y-1.5">
          <p className="text-[11px] text-amber-300">{result.message}</p>
          {result.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">Try:</span>
              {result.suggestions.map((alt) => (
                <button
                  key={alt}
                  type="button"
                  onClick={() => {
                    onUserEdit?.();
                    onChange(alt);
                  }}
                  className="rounded-full border border-primary/40 bg-primary/10 hover:bg-primary/20 text-purple-200 px-2.5 py-0.5 text-[11px] font-mono transition-colors"
                >
                  {alt}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
