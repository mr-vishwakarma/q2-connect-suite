import { motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { AspectRatio } from '@/components/ui/aspect-ratio';

const ABOUT_PILLARS = [
  'Simpler day-to-day management for wardens and administrators',
  'Clearer visibility across rooms, occupancy, and monthly collections',
  'Organized student profiles, guardian contacts, and payment history',
  'Coordinated hostel operations with digital receipts and service tools',
];

export function AboutSection() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <section
      id="about"
      className="w-full bg-[#F8FAFC] py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 border-t border-slate-200/70"
      aria-labelledby="about-hosteliq-heading"
    >
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Editorial Visual */}
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
            whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55 }}
            className="lg:col-span-6"
          >
            <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-200/90 bg-white p-2 sm:p-3 shadow-sm">
              <AspectRatio ratio={4 / 3} className="rounded-xl sm:rounded-2xl overflow-hidden bg-slate-100">
                <img
                  src="/assets/hostel-lifestyle.jpg"
                  alt="Modern hostel living space designed for comfortable and organized student accommodation"
                  width={1200}
                  height={900}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </AspectRatio>
            </div>
          </motion.div>

          {/* Concise Editorial Copy */}
          <motion.div
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
            whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="lg:col-span-6 space-y-5 sm:space-y-6"
          >
            <Badge
              variant="outline"
              className="rounded-full px-3.5 py-1 text-xs font-semibold border-slate-200 bg-white text-slate-700"
            >
              About Hosteliq
            </Badge>

            <h2
              id="about-hosteliq-heading"
              className="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-950 tracking-tight leading-[1.12]"
            >
              Making Hostel Management Simpler.
            </h2>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Hosteliq is a unified platform built for hostel administrators, wardens, and residents. Instead of juggling spreadsheets, paper registers, and disconnected tools, everything lives in one clear system.
            </p>

            <ul className="space-y-3 pt-1">
              {ABOUT_PILLARS.map((point) => (
                <li key={point} className="flex items-start gap-3 text-sm text-slate-700">
                  <span className="w-5 h-5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
