export interface HeroTaglineItem {
  text: string;
  /** High-contrast text color tuned for the dark lounge hero background */
  colorClass: string;
  /** Matching blinking cursor color */
  cursorClass: string;
}

export const HERO_TAGLINES: readonly HeroTaglineItem[] = [
  {
    text: 'Your Hostel. Under Control.',
    // Deep emerald green (same hue, darker & richer)
    colorClass: 'text-[#15803D]',
    cursorClass: 'bg-[#15803D] shadow-[0_0_8px_rgba(21,128,61,0.5)]',
  },
  {
    text: 'Every Room. Every Student. One Platform.',
    // Deep purple (same hue, darker & richer)
    colorClass: 'text-[#7E22CE]',
    cursorClass: 'bg-[#7E22CE] shadow-[0_0_8px_rgba(126,34,206,0.5)]',
  },
  {
    text: 'Less Paperwork. Smarter Hostel Management.',
    // Deep golden yellow (same hue, darker & richer)
    colorClass: 'text-[#CA8A04]',
    cursorClass: 'bg-[#CA8A04] shadow-[0_0_8px_rgba(202,138,4,0.5)]',
  },
];
