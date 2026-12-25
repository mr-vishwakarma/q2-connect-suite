import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function ConnectCtaSection() {
  const shouldReduceMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });
  const glowY = useTransform(scrollYProgress, [0, 1], [-22, 22]);

  return (
    <section
      ref={sectionRef}
      className="relative w-full bg-white py-16 sm:py-24 px-4 sm:px-6 lg:px-10 border-t border-slate-100 overflow-x-clip"
      aria-labelledby="connect-cta-heading"
    >
      <div className="max-w-5xl mx-auto">
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 24, scale: 0.92 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-3xl bg-slate-950 text-white px-6 sm:px-12 py-12 sm:py-16 text-center shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)] relative overflow-hidden"
        >
          <motion.div
            style={shouldReduceMotion ? undefined : { y: glowY }}
            className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(232,80,58,0.22),transparent_55%)] pointer-events-none will-change-transform"
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-2xl mx-auto space-y-4 sm:space-y-5">
            <h2
              id="connect-cta-heading"
              className="text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.15]"
            >
              Ready to Manage Your Hostel Smarter?
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Bring your hostel operations together with Hosteliq.
            </p>
            <div className="pt-3">
              <Button
                asChild
                size="lg"
                className="group h-auto rounded-full bg-[#E8503A] hover:bg-[#D43F2A] text-white pl-6 pr-2.5 py-2.5 text-sm font-semibold shadow-lg shadow-[#E8503A]/25 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                <Link to="/connect" className="inline-flex items-center gap-3">
                  <span>Connect With Us</span>
                  <span className="w-8 h-8 rounded-full bg-white text-[#E8503A] flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 landing-cta-arrow">
                    <ArrowUpRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  </span>
                </Link>
              </Button>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
