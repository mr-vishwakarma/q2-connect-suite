import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TiltCard3D } from './TiltCard3D';
import { SkeletonImage } from './SkeletonImage';
import featureRoomsBedsImg from '@/assets/landing/cutouts/feature-rooms-beds.webp';
import featureStudentRosterImg from '@/assets/landing/cutouts/feature-student-roster.webp';
import featureFeesPaymentsImg from '@/assets/landing/cutouts/feature-fees-payments.webp';
import featureDailyOpsImg from '@/assets/landing/cutouts/feature-daily-ops.webp';

interface FeaturePillar {
  id: string;
  title: string;
  description: string;
  ctaLabel: string;
  href: string;
  microLabel: string;
  image: string;
  imageAlt: string;
  cardSurfaceClass: string;
  wrapperShadowClass: string;
  haloBgClass: string;
  focusOffsetClass: string;
}

const FEATURE_PILLARS: FeaturePillar[] = [
  {
    id: 'rooms-beds',
    title: 'Rooms & Beds',
    description:
      'Track room capacity, floor occupancy, and available beds in real-time.',
    ctaLabel: 'Explore rooms',
    href: '/hostel-management-system#rooms',
    microLabel: 'Live bed mapping',
    image: featureRoomsBedsImg,
    imageAlt:
      '3D illustration of a wooden hostel bunk bed, room floor plan icons, availability pill, and room 101 key tag',
    cardSurfaceClass: 'bg-[#D3FC38] text-[#080D17]',
    wrapperShadowClass:
      'drop-shadow-[0_10px_24px_rgba(10,13,20,0.06)] hover:drop-shadow-[0_18px_36px_rgba(10,13,20,0.12)] focus-within:drop-shadow-[0_18px_36px_rgba(10,13,20,0.12)]',
    haloBgClass: 'bg-white/40 border-white/55',
    focusOffsetClass: 'focus-visible:ring-offset-[#D3FC38]',
  },
  {
    id: 'student-roster',
    title: 'Student Roster',
    description:
      'Keep student profiles, digital KYC, admissions, and records organized.',
    ctaLabel: 'Explore students',
    href: '/hostel-management-system#students',
    microLabel: 'Digital student KYC',
    image: featureStudentRosterImg,
    imageAlt:
      '3D illustration of a student hostel ID card, backpack, admission document scroll, and onboarding checklist',
    cardSurfaceClass: 'bg-[#3D7EF6] text-[#080D17]',
    wrapperShadowClass:
      'drop-shadow-[0_10px_24px_rgba(10,13,20,0.07)] hover:drop-shadow-[0_18px_36px_rgba(10,13,20,0.14)] focus-within:drop-shadow-[0_18px_36px_rgba(10,13,20,0.14)]',
    haloBgClass: 'bg-white/22 border-white/35',
    focusOffsetClass: 'focus-visible:ring-offset-[#3D7EF6]',
  },
  {
    id: 'fees-payments',
    title: 'Fees & Payments',
    description:
      'Manage recurring fees, automated billing, security deposits, and instant digital receipts.',
    ctaLabel: 'Explore payments',
    href: '/hostel-management-system#payments',
    microLabel: 'Auto-billing & receipts',
    image: featureFeesPaymentsImg,
    imageAlt:
      '3D illustration of a verified Indian Rupee fee receipt, coin stacks, security deposit pouch, and card payment terminal',
    cardSurfaceClass: 'bg-[#FF986D] text-[#080D17]',
    wrapperShadowClass:
      'drop-shadow-[0_10px_24px_rgba(10,13,20,0.06)] hover:drop-shadow-[0_18px_36px_rgba(10,13,20,0.12)] focus-within:drop-shadow-[0_18px_36px_rgba(10,13,20,0.12)]',
    haloBgClass: 'bg-white/32 border-white/45',
    focusOffsetClass: 'focus-visible:ring-offset-[#FF986D]',
  },
  {
    id: 'daily-operations',
    title: 'Daily Operations',
    description:
      'Track student complaints, leave requests, hostel rules, and warden workflows.',
    ctaLabel: 'Explore operations',
    href: '/hostel-management-system#operations',
    microLabel: 'Warden & service desk',
    image: featureDailyOpsImg,
    imageAlt:
      '3D illustration of a hostel operations checklist, leave calendar, warden desk bell, complaint bubble, and keys',
    cardSurfaceClass:
      'bg-white border border-slate-200/90 sm:border-0 text-[#080D17]',
    wrapperShadowClass:
      'drop-shadow-[0_10px_26px_rgba(15,23,42,0.07)] hover:drop-shadow-[0_18px_38px_rgba(15,23,42,0.12)] focus-within:drop-shadow-[0_18px_38px_rgba(15,23,42,0.12)]',
    haloBgClass: 'bg-[#CFA8FF]/16 border-[#CFA8FF]/30',
    focusOffsetClass: 'focus-visible:ring-offset-white',
  },
];

/**
 * Editorial 4-pillar product feature showcase section ("Everything your hostel needs").
 */
export function FeaturePillarsSection() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <section
      id="platform"
      aria-labelledby="feature-pillars-heading"
      className="w-full bg-transparent py-12 sm:py-16 lg:py-20 px-3 sm:px-6 lg:px-10 overflow-x-clip"
    >
      <div className="max-w-[1120px] mx-auto">
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-xl mb-7 sm:mb-9 space-y-2.5 sm:space-y-3"
        >
          <h2
            id="feature-pillars-heading"
            className="landing-display-heading text-3xl sm:text-4xl lg:text-5xl text-slate-950"
          >
            Everything your hostel needs
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-xl leading-relaxed">
            Manage students, rooms, payments, and everyday hostel operations on one connected
            platform. Purpose-built for modern student housing.
          </p>
        </motion.div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4" style={{ perspective: '1100px' }}>
          {FEATURE_PILLARS.map((card, idx) => (
            <motion.div
              key={card.id}
              initial={
                shouldReduceMotion
                  ? { opacity: 1, y: 0, scale: 1, rotateX: 0 }
                  : { opacity: 0, y: 28, scale: 0.93, rotateX: 8 }
              }
              whileInView={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{
                duration: shouldReduceMotion ? 0 : 0.52,
                delay: shouldReduceMotion ? 0 : idx * 0.07,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="h-full"
            >
              <TiltCard3D
                data-tilt-card={card.id}
                maxTilt={10}
                perspective={950}
                glare
                glareClassName="rounded-2xl sm:rounded-none landing-card-chamfer"
                className={cn(
                  'h-full transition-[filter] duration-300',
                  card.wrapperShadowClass
                )}
              >
                <article
                  className={cn(
                    'group relative h-full flex flex-col justify-between overflow-hidden rounded-2xl sm:rounded-none landing-card-chamfer',
                    card.cardSurfaceClass
                  )}
                >
                  {/* Upper Multi-Layer 3D Cutout Visual Container */}
                  <div className="px-2.5 pt-3.5 sm:px-4 sm:pt-5 pb-1 flex items-center justify-center">
                    <div className="relative w-full aspect-[5/4] flex items-center justify-center">
                      {/* Rear soft depth ring sitting beneath the transparent cutout */}
                      <div
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute w-[74%] aspect-square rounded-full border transition-transform duration-500 ease-out group-hover:scale-105',
                          card.haloBgClass
                        )}
                      />
                      <div className="landing-tilt-art relative z-10 h-full aspect-square max-w-full flex items-center justify-center">
                        <SkeletonImage
                          tone="light"
                          skeletonClassName="rounded-full"
                          src={card.image}
                          alt={card.imageAlt}
                          width={640}
                          height={640}
                          loading="lazy"
                          decoding="async"
                          className={cn(
                            'w-full h-full object-contain select-none [filter:drop-shadow(0_14px_18px_rgba(8,13,23,0.18))]',
                            !shouldReduceMotion &&
                              'transition-transform duration-500 ease-out group-hover:scale-[1.08]'
                          )}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Card Copy & Action Footer */}
                  <div className="flex-1 flex flex-col justify-between p-3 sm:p-4 pt-1.5 sm:pt-2">
                    <div className="space-y-1 sm:space-y-1.5">
                      <h3 className="font-display font-extrabold text-lg sm:text-2xl leading-[1.04] tracking-tight text-[#080D17]">
                        {card.title}
                      </h3>
                      <p className="text-[11px] sm:text-xs text-[#080D17]/90 leading-snug sm:leading-relaxed">
                        {card.description}
                      </p>
                    </div>

                    <div className="pt-3 sm:pt-4 mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                      <Link
                        to={card.href}
                        className={cn(
                          'group/cta inline-flex items-center justify-center gap-1 rounded-full bg-[#0B0E14] hover:bg-[#171D29] text-white px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 landing-pill-cta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#080D17] focus-visible:ring-offset-2',
                          card.focusOffsetClass
                        )}
                      >
                        <span>{card.ctaLabel}</span>
                        <ArrowRight
                          className={cn(
                            'w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 landing-cta-arrow',
                            !shouldReduceMotion &&
                              'transition-transform duration-200 group-hover/cta:translate-x-0.5 group-focus-visible/cta:translate-x-0.5'
                          )}
                          aria-hidden="true"
                        />
                      </Link>
                      <span className="hidden sm:inline text-[10px] font-medium text-[#080D17]/80 leading-tight">
                        {card.microLabel}
                      </span>
                    </div>
                  </div>
                </article>
              </TiltCard3D>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
