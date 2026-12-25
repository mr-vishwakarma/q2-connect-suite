import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { HERO_TAGLINES, type HeroTaglineItem } from './heroTaglines';

export interface TypewriterTaglineProps {
  taglines?: readonly HeroTaglineItem[];
  typingSpeedMs?: number;
  erasingSpeedMs?: number;
  holdDurationMs?: number;
  pauseBetweenMs?: number;
  className?: string;
}

type Phase = 'typing' | 'holding' | 'erasing' | 'pausing';

/**
 * Fixed-height typing <h1> for Hosteliq hero taglines.
 * - Types each tagline in its distinct color (green, purple, yellow), holds 1.8s, erases smoothly, and cycles.
 * - Fixed vertical reserve prevents layout shift (zero CLS) as text changes.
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
  const activeItem = safeTaglines[taglineIndex % safeTaglines.length];
  const activeText = activeItem.text;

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

  const displayedItem = shouldReduceMotion ? safeTaglines[0] : activeItem;
  const displayedText = shouldReduceMotion
    ? safeTaglines[0].text
    : activeText.slice(0, charCount);

  return (
    <div
      className={cn(
        'w-full min-h-[4.6rem] xs:min-h-[5.4rem] sm:min-h-[6.8rem] md:min-h-[7.6rem] lg:min-h-[8.2rem] flex items-center justify-center px-1',
        className
      )}
    >
      <h1
        data-testid="hero-typed-tagline"
        data-active-tagline={displayedItem.text}
        className="text-[28px] xs:text-[32px] sm:text-5xl md:text-[56px] lg:text-[64px] font-extrabold tracking-tight leading-[1.08] font-sans"
      >
        <span className="sr-only">
          {safeTaglines.map((t) => t.text).join(' ')}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'transition-colors duration-200 drop-shadow-[0_4px_18px_rgba(0,0,0,0.92)] [text-shadow:0_2px_10px_rgba(0,0,0,0.75)]',
            displayedItem.colorClass
          )}
        >
          <span>{displayedText}</span>
          {!shouldReduceMotion && (
            <span
              className={cn(
                'landing-typing-cursor inline-block w-[3px] sm:w-[4px] md:w-[5px] h-[0.92em] ml-1.5 align-[-0.1em] rounded-full',
                displayedItem.cursorClass
              )}
              aria-hidden="true"
            />
          )}
        </span>
      </h1>
    </div>
  );
}
