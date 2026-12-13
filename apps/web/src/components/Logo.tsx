import { motion } from 'motion/react';

interface LogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
  thick?: boolean;
}

export function Logo({
  size = 20,
  className = '',
  animated = false,
  thick = false,
}: LogoProps) {
  const barHeight = thick || animated ? 3.5 : 2.6;
  const barRx = barHeight / 2;
  const y1 = thick || animated ? 3.5 : 4.5;
  const y2 = thick || animated ? 10.25 : 10.7;
  const y3 = thick || animated ? 17.0 : 16.9;

  if (animated) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        {/* Top bar */}
        <motion.rect
          x="2.5"
          y={y1}
          width="19"
          height={barHeight}
          rx={barRx}
          fill="currentColor"
          animate={{ opacity: [0.65, 1, 0.65] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
        />

        {/* Middle bar track */}
        <rect
          x="2.5"
          y={y2}
          width="19"
          height={barHeight}
          rx={barRx}
          fill="currentColor"
          opacity={0.18}
        />

        {/* Middle colored line continuously filling */}
        <motion.rect
          x="2.5"
          y={y2}
          width="19"
          height={barHeight}
          rx={barRx}
          fill="var(--brand)"
          animate={{ scaleX: [0.12, 1, 0.12] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transformOrigin: '2.5px 12px' }}
        />

        {/* Bottom bar */}
        <motion.rect
          x="2.5"
          y={y3}
          width="19"
          height={barHeight}
          rx={barRx}
          fill="currentColor"
          animate={{ opacity: [0.65, 1, 0.65] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut', delay: 0.25 }}
        />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y={y1} width="18" height={barHeight} rx={barRx} fill="currentColor" />
      <rect x="3" y={y2} width="12.5" height={barHeight} rx={barRx} fill="var(--brand)" />
      <rect x="3" y={y3} width="18" height={barHeight} rx={barRx} fill="currentColor" />
    </svg>
  );
}
