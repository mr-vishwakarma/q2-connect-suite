import { motion, useReducedMotion } from 'framer-motion';
import { Building2, ClipboardCheck, LineChart, ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

const STEPS = [
  {
    number: '01',
    title: 'Set Up Your Hostel',
    description: 'Configure your hostel and organize its operations.',
    icon: Building2,
  },
  {
    number: '02',
    title: 'Manage Everyday Activities',
    description: 'Handle student records, rooms, fees and supported services.',
    icon: ClipboardCheck,
  },
  {
    number: '03',
    title: 'Stay in Control',
    description: "Get a clearer overview of your hostel's activity and performance.",
    icon: LineChart,
  },
];

export function HowItWorksSection() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <section
      className="w-full bg-white py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 border-t border-slate-100"
      aria-labelledby="how-it-works-heading"
    >
      <div className="max-w-7xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-16 space-y-3 sm:space-y-4">
          <Badge
            variant="outline"
            className="rounded-full px-3.5 py-1 text-xs font-semibold border-slate-200 bg-slate-50 text-slate-700"
          >
            How Hosteliq Works
          </Badge>
          <h2
            id="how-it-works-heading"
            className="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-950 tracking-tight leading-[1.12]"
          >
            Simple to Start. Easier to Manage.
          </h2>
        </div>

        <div className="relative grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            const hasNext = idx < STEPS.length - 1;
            return (
              <motion.div
                key={step.number}
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 16 }}
                whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: idx * 0.08 }}
                className="relative flex flex-col items-start p-6 sm:p-7 rounded-2xl bg-[#F8FAFC]/80 border border-slate-200/80"
              >
                <div className="w-full flex items-center justify-between mb-6">
                  <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-900 shadow-2xs">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-bold font-mono text-slate-400 tracking-widest">
                    STEP {step.number}
                  </span>
                </div>

                <h3 className="text-lg sm:text-xl font-bold text-slate-950 mb-2">
                  {step.title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {step.description}
                </p>

                {hasNext && (
                  <div
                    className="hidden md:flex items-center justify-center absolute top-1/2 -right-5 lg:-right-6 -translate-y-1/2 w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-400 shadow-xs z-10"
                    aria-hidden="true"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
