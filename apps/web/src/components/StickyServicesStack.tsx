import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { EASE_OUT_EXPO } from '../lib/motion';

export interface WorkspaceFeatureCard {
  index: string;
  tag: string;
  title: string;
  summary: string;
  bullets: string[];
  accent: string;
  preview: React.ReactNode;
}

interface StickyCardProps {
  card: WorkspaceFeatureCard;
  i: number;
  total: number;
  progress: ReturnType<typeof useScroll>['scrollYProgress'];
}

function StickyCard({ card, i, total, progress }: StickyCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const rangeStart = i / total;
  const targetScale = 1 - (total - 1 - i) * 0.024;
  const scale = useTransform(progress, [rangeStart, 1], [1, targetScale]);

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
      className="sticky mb-8 will-change-transform last:mb-0"
      style={{
        top: `${76 + i * 12}px`,
        zIndex: i + 1,
      }}
    >
      <motion.div
        style={{
          scale,
          transformOrigin: 'top center',
          backgroundColor: 'rgba(20, 19, 17, 0.98)',
        }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 100;
          const y = ((e.clientY - rect.top) / rect.height) * 100;
          e.currentTarget.style.setProperty('--spot-x', `${x}%`);
          e.currentTarget.style.setProperty('--spot-y', `${y}%`);
        }}
        className="group grain gborder relative overflow-hidden rounded-2xl bg-[#141311] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.72)] will-change-transform md:p-8"
      >
        {/* Cursor spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background:
              'radial-gradient(560px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgba(127, 208, 217, 0.08), transparent 60%)',
          }}
        />

        <div className="relative z-10 grid items-center gap-8 lg:grid-cols-12">
          {/* Left copy */}
          <div className="lg:col-span-5">
            <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-white/50">
              <span style={{ color: card.accent }}>{card.index}</span>
              <span>/</span>
              <span>{card.tag}</span>
            </div>

            <h3 className="mt-3 text-[26px] font-semibold leading-[1.15] tracking-[-0.025em] text-white md:text-[30px]">
              {card.title}
            </h3>

            <p className="mt-3 text-[14px] leading-[22px] text-white/65">{card.summary}</p>

            <ul className="mt-5 space-y-2 border-t border-white/10 pt-4">
              {card.bullets.map((b) => (
                <li key={b} className="flex items-center gap-2.5 text-[13px] text-white/75">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: card.accent }}
                  />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right 16:9 dark mini UI preview */}
          <div className="lg:col-span-7">
            <div className="gborder relative aspect-video w-full overflow-hidden rounded-xl bg-[#161615] p-3 shadow-inner">
              {card.preview}
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

interface StickyServicesStackProps {
  cards: WorkspaceFeatureCard[];
}

export function StickyServicesStack({ cards }: StickyServicesStackProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end end'],
  });

  return (
    <div ref={containerRef} className="relative pb-10">
      {cards.map((card, i) => (
        <StickyCard
          key={card.index}
          card={card}
          i={i}
          total={cards.length}
          progress={scrollYProgress}
        />
      ))}
    </div>
  );
}
