import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { KeyRound, MessageSquare, ShieldCheck, type LucideIcon } from 'lucide-react';
import securityKeysCluster from '@/assets/landing/security-keys-cluster.jpg';
import { TiltCard3D } from './TiltCard3D';

interface SecurityBenefitCard {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

interface AssuranceTile {
  metric: string;
  label: string;
}

const SECURITY_BENEFITS: readonly SecurityBenefitCard[] = [
  {
    id: 'access-control',
    title: 'Secure Access Control',
    description:
      'Manage hostel access, gate passes, and resident entry with organized access records.',
    icon: KeyRound,
  },
  {
    id: 'verified-kyc',
    title: 'Verified Student KYC',
    description:
      'Keep student records, identity details, and emergency contact information organized.',
    icon: ShieldCheck,
  },
  {
    id: 'warden-support',
    title: 'Warden & Support',
    description:
      'Keep hostel communication organized with complaints, suggestions, and operational updates.',
    icon: MessageSquare,
  },
];

const ARCHITECTURAL_ASSURANCES: readonly AssuranceTile[] = [
  {
    metric: 'HTTPS',
    label: 'HSTS & TLS encrypted portal',
  },
  {
    metric: '100%',
    label: 'Strict organization tenant isolation',
  },
  {
    metric: 'RBAC',
    label: 'Scoped owner, warden & student access',
  },
  {
    metric: 'QR',
    label: 'Cryptographic receipt verification',
  },
  {
    metric: 'Audit',
    label: 'Timestamped fee & action logging',
  },
];

const SECURITY_REVEAL_ORIGIN: Record<SecurityBenefitCard['id'], { x: number; y: number; scale: number; rotateX: number; rotateY: number; direction: 'left' | 'center' | 'right' }> = {
  'access-control': { x: -72, y: 12, scale: 0.96, rotateX: 0, rotateY: 12, direction: 'left' },
  'verified-kyc': { x: 0, y: 30, scale: 0.86, rotateX: 10, rotateY: 0, direction: 'center' },
  'warden-support': { x: 72, y: 12, scale: 0.96, rotateX: 0, rotateY: -12, direction: 'right' },
};

export function SecurityObsessedSection() {
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });
  const keysParallaxY = useTransform(scrollYProgress, [0, 1], [22, -22]);
  const keysRotate = useTransform(scrollYProgress, [0, 1], [-6, 6]);
  const keysScale = useTransform(scrollYProgress, [0, 0.5, 1], [0.94, 1.06, 0.98]);

  return (
    <section
      ref={sectionRef}
      id="security"
      className="relative w-full bg-transparent py-12 sm:py-16 lg:py-20 px-4 sm:px-6 lg:px-10 overflow-x-clip border-t border-slate-900/10"
      aria-labelledby="security-obsessed-heading"
    >
      <div className="max-w-5xl mx-auto">
        {/* Upper editorial header row + compact overlapping studio 3D keys */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6 mb-5 lg:mb-0">
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-xl space-y-2.5 sm:space-y-3 sm:pb-6"
          >
            <h2
              id="security-obsessed-heading"
              className="landing-display-heading text-3xl sm:text-4xl lg:text-5xl text-slate-950"
            >
              Security obsessed, on your behalf
            </h2>
            <p className="text-xs sm:text-sm lg:text-[15px] text-slate-600 max-w-lg leading-relaxed">
              Protecting student information, securing payments, and keeping hostel operations under control.
            </p>
          </motion.div>

          <motion.div
            initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="flex justify-center sm:justify-end shrink-0 sm:-mb-4 sm:mr-1 relative z-20 pointer-events-none select-none"
          >
            <motion.div
              className="will-change-transform"
              style={shouldReduceMotion ? undefined : { y: keysParallaxY, rotate: keysRotate, scale: keysScale }}
            >
              <img
                src={securityKeysCluster}
                alt="3D padlock, brass and steel room keys, RFID fob, and Room 101 Hosteliq metal tag"
                width={720}
                height={720}
                loading="lazy"
                decoding="async"
                className="landing-keys-float w-40 h-40 sm:w-48 sm:h-48 lg:w-56 lg:h-56 object-contain mix-blend-multiply [filter:contrast(1.03)_brightness(1.01)] [mask-image:radial-gradient(closest-side,black_62%,rgba(0,0,0,0.45)_82%,transparent_98%)] [-webkit-mask-image:radial-gradient(closest-side,black_62%,rgba(0,0,0,0.45)_82%,transparent_98%)]"
              />
            </motion.div>
          </motion.div>
        </div>

        {/* Three white chamfered benefit cards with Left / Center-Zoom / Right directional reveals */}
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 relative z-10"
          style={{ perspective: '1100px' }}
        >
          {SECURITY_BENEFITS.map((benefit, idx) => {
            const Icon = benefit.icon;
            const origin = SECURITY_REVEAL_ORIGIN[benefit.id] ?? {
              x: 0,
              y: 24,
              scale: 0.94,
              rotateX: 0,
              rotateY: 0,
              direction: 'center',
            };
            return (
              <motion.div
                key={benefit.id}
                data-reveal-direction={origin.direction}
                initial={
                  shouldReduceMotion
                    ? { opacity: 1, x: 0, y: 0, scale: 1, rotateX: 0, rotateY: 0 }
                    : {
                        opacity: 0,
                        x: origin.x,
                        y: origin.y,
                        scale: origin.scale,
                        rotateX: origin.rotateX,
                        rotateY: origin.rotateY,
                      }
                }
                whileInView={{ opacity: 1, x: 0, y: 0, scale: 1, rotateX: 0, rotateY: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{
                  duration: shouldReduceMotion ? 0 : 0.65,
                  delay: shouldReduceMotion ? 0 : idx === 1 ? 0.08 : 0.02,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="h-full"
              >
                <TiltCard3D data-tilt-card={benefit.id} maxTilt={6} perspective={950} glare={false}>
                  <article className="h-full bg-white border border-slate-200/90 rounded-2xl landing-card-chamfer p-4 sm:p-5 shadow-sm flex flex-col justify-between transition-shadow duration-200 hover:shadow-md">
                    <div>
                      <div className="bg-[#0B0E14] text-[#D3FC38] rounded-lg w-8 h-8 flex items-center justify-center mb-4 sm:mb-5 shrink-0">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <h3 className="font-display font-bold text-xl sm:text-[22px] leading-tight tracking-tight text-slate-950 mb-1.5">
                        {benefit.title}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {benefit.description}
                      </p>
                    </div>
                  </article>
                </TiltCard3D>
              </motion.div>
            );
          })}
        </div>

        {/* Bottom 5-tile architectural assurance bar (no orphan holes across breakpoints) */}
        <div
          className="flex flex-wrap lg:flex-nowrap justify-center gap-2.5 sm:gap-3 mt-3.5 sm:mt-4"
          aria-label="Verified Hosteliq security and operational assurances"
        >
          {ARCHITECTURAL_ASSURANCES.map((item, idx) => (
            <motion.div
              key={item.metric}
              initial={shouldReduceMotion ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 14, scale: 0.94 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: shouldReduceMotion ? 0 : 0.42,
                delay: shouldReduceMotion ? 0 : 0.1 + idx * 0.05,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="w-[calc(50%-5px)] last:w-full sm:w-[calc(33.333%-8px)] sm:last:w-[calc(33.333%-8px)] lg:w-auto lg:last:w-auto lg:flex-1 bg-white border border-slate-200/90 rounded-xl p-3 sm:p-4 shadow-sm flex flex-col justify-between gap-1.5 transition-[transform,box-shadow] duration-200 hover:shadow-md"
            >
              <span className="font-display font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-slate-950">
                {item.metric}
              </span>
              <span className="text-[11px] text-slate-600 leading-snug">
                {item.label}
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
