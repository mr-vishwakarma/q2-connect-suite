export function BlackTransitionSection() {
  return (
    <section
      className="relative w-full overflow-hidden select-none pointer-events-none"
      aria-label="Transition Stage"
    >
      {/* Smoothly blends from the hero stage soft grey (#E2E6EA) into deep obsidian (#050505) */}
      <div className="w-full h-24 sm:h-36 md:h-48 bg-gradient-to-b from-[#E2E6EA] via-[#101216] to-[#050505]" />

      {/* Minimal, pure black cinematic pause */}
      <div className="w-full h-[36vh] sm:h-[48vh] md:h-[56vh] bg-[#050505] flex items-center justify-center relative">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.035)_0%,transparent_70%)]" />
      </div>

      {/* Smoothly transitions from deep black (#050505) into pure white (#FFFFFF) */}
      <div className="w-full h-24 sm:h-36 md:h-48 bg-gradient-to-b from-[#050505] via-[#262930]/25 to-white" />
    </section>
  );
}
