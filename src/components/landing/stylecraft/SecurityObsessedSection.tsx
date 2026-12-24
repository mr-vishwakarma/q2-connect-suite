import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { KeyRound, MessageSquare, ShieldCheck, type LucideIcon } from 'lucide-react';
import securityKeysCluster from '@/assets/landing/security-keys-cluster.jpg';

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

export function SecurityObsessedSection() {
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });
  const keysParallaxY = useTransform(scrollYProgress, [0, 1], [12, -12]);

  return (
    <section
      ref={sectionRef}
      id="security"
      className="relative w-full bg-[#F6F7F9] py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 overflow-x-clip border-t border-slate-200/70"
      aria-labelledby="security-obsessed-heading"
    >
      <div className="max-w-7xl mx-auto">
        {/* Upper editorial header row + desktop overlapping studio 3D keys */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 lg:gap-8 mb-6 lg:mb-0">
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-2xl space-y-4 lg:pb-10"
          >
            <h2
              id="security-obsessed-heading"
              className="landing-display-heading text-4xl sm:text-5xl lg:text-6xl text-slate-950"
            >
              Security obsessed, on your behalf
            </h2>
            <p className="text-sm sm:text-base lg:text-[17px] text-slate-600 max-w-xl leading-relaxed">
              Protecting student information, securing payments, and keeping hostel operations under control.
            </p>
          </motion.div>

          <motion.div
            initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="flex justify-center lg:justify-end shrink-0 lg:-mb-6 lg:mr-2 relative z-20 pointer-events-none select-none"
          >
            <motion.div
              className="will-change-transform"
              style={shouldReduceMotion ? undefined : { y: keysParallaxY }}
            >
              <img
                src={securityKeysCluster}
                alt="3D padlock, brass and steel room keys, RFID fob, and Room 101 Hosteliq metal tag"
                width={720}
                height={720}
                loading="lazy"
                decoding="async"
                className="landing-keys-float w-56 h-56 sm:w-64 sm:h-64 lg:w-[296px] lg:h-[296px] xl:w-[328px] xl:h-[328px] object-contain mix-blend-multiply [filter:contrast(1.03)_brightness(1.01)] [mask-image:radial-gradient(closest-side,black_62%,rgba(0,0,0,0.45)_82%,transparent_98%)] [-webkit-mask-image:radial-gradient(closest-side,black_62%,rgba(0,0,0,0.45)_82%,transparent_98%)]"
              />
            </motion.div>
          </motion.div>
        </div>

        {/* Three white chamfered benefit cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 relative z-10">
          {SECURITY_BENEFITS.map((benefit, idx) => {
            const Icon = benefit.icon;
            return (
              <motion.article
                key={benefit.id}
                initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: shouldReduceMotion ? 0 : 0.45,
                  delay: shouldReduceMotion ? 0 : idx * 0.06,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className={`bg-white border border-slate-200/90 rounded-2xl landing-card-chamfer p-6 sm:p-7 shadow-sm flex flex-col justify-between transition-[transform,box-shadow] duration-200 hover:shadow-md ${
                  shouldReduceMotion ? '' : 'hover:-translate-y-1'
                }`}
              >
                <div>
                  <div className="bg-[#0B0E14] text-[#D3FC38] rounded-xl w-10 h-10 flex items-center justify-center mb-7 sm:mb-8 shrink-0">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display font-bold text-2xl sm:text-[26px] leading-tight tracking-tight text-slate-950 mb-2.5">
                    {benefit.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {benefit.description}
                  </p>
                </div>
              </motion.article>
            );
          })}
        </div>

        {/* Bottom 5-tile architectural assurance bar (no orphan holes across breakpoints) */}
        <div
          className="flex flex-wrap lg:flex-nowrap justify-center gap-3 mt-5"
          aria-label="Verified Hosteliq security and operational assurances"
        >
          {ARCHITECTURAL_ASSURANCES.map((item, idx) => (
            <motion.div
              key={item.metric}
              initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: shouldReduceMotion ? 0 : 0.38,
                delay: shouldReduceMotion ? 0 : idx * 0.05,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="w-[calc(50%-6px)] last:w-full sm:w-[calc(33.333%-8px)] sm:last:w-[calc(33.333%-8px)] lg:w-auto lg:last:w-auto lg:flex-1 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-2 transition-[transform,box-shadow] duration-200 hover:shadow-md"
            >
              <span className="font-display font-extrabold text-2xl sm:text-[28px] leading-none tracking-tight text-slate-950">
                {item.metric}
              </span>
              <span className="text-xs text-slate-600 leading-snug">
                {item.label}
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
