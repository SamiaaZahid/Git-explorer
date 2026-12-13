import { useEffect, useRef } from 'react';

const ASCII_RAMP = ' .:-=+*#%@';

interface AsciiDitherBackgroundProps {
  className?: string;
  ink?: string;
  opacity?: number;
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2D(xi, yi);
  const b = hash2D(xi + 1, yi);
  const c = hash2D(xi, yi + 1);
  const d = hash2D(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function AsciiDitherBackground({
  className = '',
  ink = '#d8d4c8',
  opacity = 0.3,
}: AsciiDitherBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const pointer = { x: -9999, y: -9999, active: false };
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastFrame = 0;
    const cellW = 13;
    const cellH = 17;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active =
        pointer.x >= 0 && pointer.x <= rect.width && pointer.y >= 0 && pointer.y <= rect.height;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave);

    const draw = (time: number) => {
      const t = time * 0.00045;
      ctx.clearRect(0, 0, width, height);
      ctx.font = '500 12px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const cols = Math.ceil(width / cellW);
      const rows = Math.ceil(height / cellH);

      for (let r = 0; r < rows; r++) {
        const cy = r * cellH + cellH * 0.5;
        // Fade softly near top and bottom edges
        const vEdge = Math.sin(Math.min(1, Math.max(0, cy / height)) * Math.PI);
        if (vEdge < 0.05) continue;

        for (let c = 0; c < cols; c++) {
          const cx = c * cellW + cellW * 0.5;
          const n1 = valueNoise(c * 0.14 + t, r * 0.14 - t * 0.7);
          const n2 = valueNoise(c * 0.28 - t * 0.5, r * 0.28 + t * 0.4);
          let val = n1 * 0.65 + n2 * 0.35;

          let boost = 0;
          if (pointer.active) {
            const dx = cx - pointer.x;
            const dy = cy - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 170) {
              boost = (1 - dist / 170) * 0.55;
              val = Math.min(1, val + boost * 0.65);
            }
          }

          const idx = Math.min(
            ASCII_RAMP.length - 1,
            Math.max(0, Math.floor(val * ASCII_RAMP.length)),
          );
          const ch = ASCII_RAMP[idx] ?? ' ';
          if (ch === ' ') continue;

          const alpha = Math.min(0.9, opacity * vEdge * (0.45 + val * 0.85) + boost * 0.42);
          ctx.fillStyle = boost > 0.18 ? '#7fd0d9' : ink;
          ctx.globalAlpha = alpha;
          ctx.fillText(ch, cx, cy);
        }
      }
      ctx.globalAlpha = 1;
    };

    if (prefersReduced) {
      draw(0);
    } else {
      const loop = (now: number) => {
        rafId = requestAnimationFrame(loop);
        if (now - lastFrame < 1000 / 30) return;
        lastFrame = now;
        draw(now);
      };
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [ink, opacity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
