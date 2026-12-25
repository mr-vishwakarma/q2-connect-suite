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
    // Refined soft emerald green — crisp and calm over the dark lounge photo
    colorClass: 'text-[#86EFAC]',
    cursorClass: 'bg-[#86EFAC] shadow-[0_0_8px_rgba(134,239,172,0.55)]',
  },
  {
    text: 'Every Room. Every Student. One Platform.',
    // Soft luminous lavender / purple
    colorClass: 'text-[#DFC4FF]',
    cursorClass: 'bg-[#DFC4FF] shadow-[0_0_8px_rgba(223,196,255,0.55)]',
  },
  {
    text: 'Less Paperwork. Smarter Hostel Management.',
    // Warm champagne yellow harmonizing with the peach-ivory page canvas
    colorClass: 'text-[#FDE68A]',
    cursorClass: 'bg-[#FDE68A] shadow-[0_0_8px_rgba(253,230,138,0.55)]',
  },
];
