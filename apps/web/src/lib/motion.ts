import { useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';

export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const SPRING_GENTLE = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 26,
  mass: 0.9,
};

let sharedLenis: Lenis | null = null;

export function getLenis(): Lenis | null {
  return sharedLenis;
}

export function useLenisScroll(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.2,
    });
    sharedLenis = lenis;

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      if (sharedLenis === lenis) sharedLenis = null;
    };
  }, [enabled]);
}

export function scrollToTopSmooth() {
  if (sharedLenis) {
    sharedLenis.scrollTo(0, { duration: 1.1 });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

/**
 * Streams a full string word-by-word so AI answers and commit explanations
 * feel alive without losing instant completion when reduced-motion is on.
 */
export function useStream(text: string, active: boolean, wordsPerTick = 1, intervalMs = 40) {
  const [visibleCount, setVisibleCount] = useState(0);
  const wordsRef = useRef<string[]>([]);

  useEffect(() => {
    const words = text ? text.split(/(\s+)/) : [];
    wordsRef.current = words;

    if (!active || !text) {
      setVisibleCount(words.length);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setVisibleCount(words.length);
      return;
    }

    setVisibleCount(0);
    const id = window.setInterval(() => {
      setVisibleCount((prev) => {
        const next = prev + wordsPerTick * 2;
        if (next >= words.length) {
          window.clearInterval(id);
          return words.length;
        }
        return next;
      });
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [text, active, wordsPerTick, intervalMs]);

  const words = text ? text.split(/(\s+)/) : [];
  const done = visibleCount >= words.length;
  const shown = done ? text : words.slice(0, visibleCount).join('');

  return { shown, done };
}
