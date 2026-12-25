import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

export const HERO_TAGLINES = [
  'Your Hostel. Under Control.',
  'Every Room. Every Student. One Platform.',
  'Less Paperwork. Smarter Hostel Management.',
] as const;

export interface TypewriterTaglineProps {
  taglines?: readonly string[];
  typingSpeedMs?: number;
  erasingSpeedMs?: number;
  holdDurationMs?: number;
  pauseBetweenMs?: number;
  className?: string;
}

type Phase = 'typing' | 'holding' | 'erasing' | 'pausing';

/**
 * Fixed-height typing animation for Hosteliq hero taglines.
 * - Types each tagline, holds for 1.8s (1800ms), erases smoothly, and moves to the next.
 * - Reserves vertical height so surrounding layout never jumps (zero CLS).
 * - Respects prefers-reduced-motion by rendering the first tagline statically.
 */
export function TypewriterTagline({
  taglines = HERO_TAGLINES,
  typingSpeedMs = 55,
  erasingSpeedMs = 30,
  holdDurationMs = 1800,
  pauseBetweenMs = 260,
  className,
}: TypewriterTaglineProps) {
  const shouldReduceMotion = useReducedMotion();
  const [taglineIndex, setTaglineIndex] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [phase, setPhase] = useState<Phase>('typing');

  const safeTaglines = taglines.length > 0 ? taglines : HERO_TAGLINES;
  const activeText = safeTaglines[taglineIndex % safeTaglines.length];

  useEffect(() => {
    if (shouldReduceMotion) return;

    let timer: ReturnType<typeof setTimeout>;

    if (phase === 'typing') {
      if (charCount < activeText.length) {
        timer = setTimeout(() => setCharCount((c) => c + 1), typingSpeedMs);
      } else {
        timer = setTimeout(() => setPhase('holding'), 0);
      }
    } else if (phase === 'holding') {
      timer = setTimeout(() => setPhase('erasing'), holdDurationMs);
    } else if (phase === 'erasing') {
      if (charCount > 0) {
        timer = setTimeout(() => setCharCount((c) => c - 1), erasingSpeedMs);
      } else {
        timer = setTimeout(() => setPhase('pausing'), 0);
      }
    } else {
      timer = setTimeout(() => {
        setTaglineIndex((i) => (i + 1) % safeTaglines.length);
        setPhase('typing');
      }, pauseBetweenMs);
    }

    return () => clearTimeout(timer);
  }, [
    activeText.length,
    charCount,
    erasingSpeedMs,
    holdDurationMs,
    pauseBetweenMs,
    phase,
    safeTaglines.length,
    shouldReduceMotion,
    typingSpeedMs,
  ]);

  const displayedText = shouldReduceMotion
    ? safeTaglines[0]
    : activeText.slice(0, charCount);

  return (
    <div
      className={cn(
        'w-full min-h-[3.8rem] xs:min-h-[4.2rem] sm:min-h-[4.8rem] md:min-h-[5.4rem] flex items-center justify-center px-1',
        className
      )}
    >
      <span className="sr-only">{safeTaglines.join(' ')}</span>
      <p
        aria-hidden="true"
        data-testid="hero-typed-tagline"
        data-active-tagline={shouldReduceMotion ? safeTaglines[0] : activeText}
        className="text-[21px] xs:text-[25px] sm:text-4xl md:text-[42px] lg:text-[46px] font-bold tracking-tight leading-[1.16] text-[#FDE9D0] drop-shadow-[0_3px_14px_rgba(0,0,0,0.88)]"
      >
        <span>{displayedText}</span>
        {!shouldReduceMotion && (
          <span
            className="landing-typing-cursor inline-block w-[3px] sm:w-[4px] h-[0.95em] ml-1 align-[-0.1em] rounded-full bg-[#E8503A] shadow-[0_0_10px_rgba(232,80,58,0.65)]"
            aria-hidden="true"
          />
        )}
      </p>
    </div>
  );
}
