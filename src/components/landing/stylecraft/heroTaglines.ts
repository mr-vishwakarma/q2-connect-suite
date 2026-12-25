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
    // Rich dark-contrast emerald green pill-free glow readable over warm dark photo
    colorClass: 'text-[#22C55E]',
    cursorClass: 'bg-[#22C55E] shadow-[0_0_12px_rgba(34,197,94,0.7)]',
  },
  {
    text: 'Every Room. Every Student. One Platform.',
    // Hosteliq signature violet / purple
    colorClass: 'text-[#CFA8FF]',
    cursorClass: 'bg-[#CFA8FF] shadow-[0_0_12px_rgba(207,168,255,0.7)]',
  },
  {
    text: 'Less Paperwork. Smarter Hostel Management.',
    // High-contrast vivid yellow
    colorClass: 'text-[#FACC15]',
    cursorClass: 'bg-[#FACC15] shadow-[0_0_12px_rgba(250,204,21,0.7)]',
  },
];
