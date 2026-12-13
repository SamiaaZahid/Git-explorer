import { useEffect, useRef } from 'react';
import { scrollToTopSmooth } from '../lib/motion';
import { Logo } from './Logo';

interface HalftoneWordmarkFooterProps {
  preset?: 'night';
  onTryDemo?: () => void;
  onOpenSettings?: () => void;
}

interface Dot {
  x: number;
  y: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  baseRadius: number;
  isEdge: boolean;
  phase: number;
}

interface ShockRing {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

export function HalftoneWordmarkFooter({
  preset = 'night',
  onTryDemo,
  onOpenSettings,
}: HalftoneWordmarkFooterProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const background = preset === 'night' ? '#0b0b0a' : '#0b0b0a';
  const ink = '#e9e4da';
  const warm = '#7fd0d9';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let dots: Dot[] = [];
    const rings: ShockRing[] = [];
    const pointer = { x: -9999, y: -9999, active: false };
    let rafId = 0;

    const buildDots = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Render wordmark offscreen to sample halftone mask
      const off = document.createElement('canvas');
      off.width = width;
      off.height = height;
      const octx = off.getContext('2d');
      if (!octx) return;

      const text = 'git history explorer';
      const maxTextWidth = width * 0.94;
      let fontSize = Math.max(36, Math.min(width * 0.125, 190));
      octx.font = `700 ${fontSize}px "Host Grotesk", sans-serif`;
      const measured = octx.measureText(text).width;
      if (measured > maxTextWidth && measured > 0) {
        fontSize = fontSize * (maxTextWidth / measured);
      }

      octx.fillStyle = '#000';
      octx.fillRect(0, 0, width, height);
      octx.fillStyle = '#fff';
      octx.font = `700 ${fontSize}px "Host Grotesk", sans-serif`;
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      // Fit cleanly horizontally and crop slightly at the bottom edge
      octx.fillText(text, width / 2, height - fontSize * 0.22);

      const img = octx.getImageData(0, 0, width, height).data;
      const step = width < 640 ? 4 : 5;
      const nextDots: Dot[] = [];

      for (let y = step / 2; y < height; y += step) {
        for (let x = step / 2; x < width; x += step) {
          const ix = Math.floor(x);
          const iy = Math.floor(y);
          const idx = (iy * width + ix) * 4;
          const lum = (img[idx] ?? 0) / 255;
          if (lum < 0.16) continue;

          // Subtle print grain jitter
          const jx = ((Math.sin(ix * 12.9898 + iy * 78.233) * 43758.5453) % 1) * 0.45;
          const jy = ((Math.cos(ix * 39.346 + iy * 11.135) * 24634.6345) % 1) * 0.45;
          const phase = ((ix * 0.13 + iy * 0.07) % (Math.PI * 2));

          nextDots.push({
            x: x + jx,
            y: y + jy,
            ox: x + jx,
            oy: y + jy,
            vx: 0,
            vy: 0,
            baseRadius: (step * 0.30) * (0.48 + lum * 0.52),
            isEdge: lum < 0.72,
            phase,
          });
        }
      }
      dots = nextDots;
    };

    buildDots();
    const ro = new ResizeObserver(buildDots);
    ro.observe(canvas);

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active =
        pointer.x >= 0 && pointer.x <= width && pointer.y >= 0 && pointer.y <= height;
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };
    const onClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      rings.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        r: 4,
        alpha: 0.9,
      });
    };

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('click', onClick);

    const renderFrame = () => {
      ctx.clearRect(0, 0, width, height);

      // Update shock rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        if (!ring) continue;
        ring.r += 11;
        ring.alpha *= 0.93;
        if (ring.alpha < 0.03) {
          rings.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.strokeStyle = warm;
        ctx.globalAlpha = ring.alpha * 0.35;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      const t = performance.now() * 0.0018;
      const repulseR = 90;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        if (!d) continue;
        const wave = prefersReduced ? 0 : Math.sin(t + d.phase + d.ox * 0.014);

        if (!prefersReduced) {
          if (pointer.active) {
            const dx = d.x - pointer.x;
            const dy = d.y - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist < repulseR && dist > 0.01) {
              const force = ((repulseR - dist) / repulseR) * 2.2;
              d.vx += (dx / dist) * force;
              d.vy += (dy / dist) * force;
            }
          }

          for (let r = 0; r < rings.length; r++) {
            const ring = rings[r];
            if (!ring) continue;
            const dx = d.x - ring.x;
            const dy = d.y - ring.y;
            const dist = Math.hypot(dx, dy);
            if (Math.abs(dist - ring.r) < 28 && dist > 0.01) {
              const push = ring.alpha * 3.0;
              d.vx += (dx / dist) * push;
              d.vy += (dy / dist) * push;
            }
          }

          // Spring back toward subtle ambient-animated rest coordinate
          const tx = d.ox + Math.cos(t * 0.8 + d.phase) * 0.65;
          const ty = d.oy + wave * 0.65;
          d.vx += (tx - d.x) * 0.11;
          d.vy += (ty - d.y) * 0.11;
          d.vx *= 0.82;
          d.vy *= 0.82;
          d.x += d.vx;
          d.y += d.vy;
        }

        const speed = Math.hypot(d.vx, d.vy);
        const radius = prefersReduced
          ? d.baseRadius
          : d.baseRadius * (0.88 + 0.16 * (wave * 0.5 + 0.5));
        ctx.beginPath();
        ctx.arc(d.x, d.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = speed > 0.75 || d.isEdge ? warm : ink;
        ctx.globalAlpha = (d.isEdge ? 0.54 : 0.88) + (prefersReduced ? 0 : wave * 0.08);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!prefersReduced) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('click', onClick);
    };
  }, [ink, warm]);

  const handleBackToTop = () => {
    scrollToTopSmooth();
  };

  return (
    <footer
      className="grain relative overflow-hidden border-t border-white/10 pt-16 text-[#e9e4da]"
      style={{ backgroundColor: background }}
    >
      <div className="mx-auto max-w-[1160px] px-5 md:px-8">
        <div className="grid gap-10 pb-14 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-2.5 text-white">
              <Logo size={20} />
              <span className="text-[15px] font-semibold tracking-[-0.02em]">
                Git History Explorer
              </span>
            </div>
            <p className="mt-3 max-w-[340px] text-[13px] leading-[20px] text-white/55">
              Explore commit lanes, import graphs, and repository Q&amp;A grounded in verifiable
              git evidence.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-6 text-[13px] md:col-span-5">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/40">
                Product
              </div>
              <ul className="mt-3 space-y-2 text-white/70">
                <li>
                  <a href="#workspace-tour" className="transition-colors hover:text-white">
                    Workspace
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onTryDemo}
                    className="transition-colors hover:text-white"
                  >
                    Demo repo
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="transition-colors hover:text-white"
                  >
                    LLM Settings
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/40">
                Source
              </div>
              <ul className="mt-3 space-y-2 text-white/70">
                <li>
                  <a
                    href="https://github.com/expressjs/express"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    expressjs/express
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/pallets/flask"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    pallets/flask
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/vitejs/vite"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    vitejs/vite
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/40">
                Docs
              </div>
              <ul className="mt-3 space-y-2 text-white/70">
                <li>
                  <span className="text-white/60">j / k navigation</span>
                </li>
                <li>
                  <span className="text-white/60">⌘K search</span>
                </li>
                <li>
                  <span className="text-white/60">/ ask with receipts</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex items-start md:col-span-2 md:justify-end">
            <button
              type="button"
              onClick={handleBackToTop}
              className="press rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 font-mono text-[12px] text-white/80 hover:border-white/30 hover:text-white"
            >
              Back to top ↑
            </button>
          </div>
        </div>
      </div>

      {/* Giant cropped halftone wordmark canvas */}
      <div className="relative h-[150px] w-full overflow-hidden sm:h-[200px] md:h-[240px]">
        <canvas
          ref={canvasRef}
          aria-label="git history explorer"
          className="h-full w-full cursor-crosshair"
        />
      </div>
    </footer>
  );
}
