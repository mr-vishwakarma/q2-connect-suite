import hostelBuilding from '@/assets/hostel-building.jpg';

interface BuildingBackgroundProps {
  showOnHome?: boolean;
}

export function BuildingBackground({ showOnHome = false }: BuildingBackgroundProps) {
  if (!showOnHome) return null;

  return (
    <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden" aria-hidden="true">
      {/* Subtle gradient overlay for text readability */}
      <div className="absolute inset-0 bg-gradient-to-b from-background/40 via-transparent to-background/60 z-10" />

      {/* Pulsing ambient blue glow behind artwork */}
      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[70vw] max-w-4xl h-[60vh] rounded-full building-bg-glow"
        style={{
          background: 'radial-gradient(ellipse at center, rgba(37, 99, 235, 0.32) 0%, transparent 70%)',
          filter: 'blur(36px)',
        }}
      />

      {/* Lightweight CSS 3D-perspective floating building artwork (replaces 858 KB Three.js bundle) */}
      <div className="absolute inset-0 flex items-center justify-center p-6 sm:p-12 [perspective:1200px]">
        <img
          src={hostelBuilding}
          alt=""
          loading="lazy"
          decoding="async"
          className="max-h-[75vh] w-auto max-w-full rounded-2xl object-contain opacity-85 shadow-2xl building-bg-float"
        />
      </div>

      {/* Shadow effect at bottom */}
      <div
        className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[60%] h-32 z-[5]"
        style={{
          background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.4) 0%, transparent 70%)',
          filter: 'blur(20px)',
        }}
      />
    </div>
  );
}
