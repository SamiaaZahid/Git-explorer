import { useEffect, useRef } from 'react';
import { scrollToTopSmooth } from '../lib/motion';
import { Logo } from './Logo';

interface HalftoneWordmarkFooterProps {
  preset?: 'night';
  onTryDemo?: () => void;
  onOpenSettings?: () => void;
}

interface Dot {
  ox: number;
  oy: number;
  baseRadius: number;
  isEdge: boolean;
  hover: number;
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
      let fontSize = Math.max(44, Math.min(width * 0.145, 240));
      octx.font = `700 ${fontSize}px "Host Grotesk", system-ui, sans-serif`;
      const measured = octx.measureText(text).width;
      if (measured > maxTextWidth && measured > 0) {
        fontSize = fontSize * (maxTextWidth / measured);
      }

      octx.fillStyle = '#000';
      octx.fillRect(0, 0, width, height);
      octx.fillStyle = '#fff';
      octx.font = `700 ${fontSize}px "Host Grotesk", system-ui, sans-serif`;
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      // Render the full wordmark visibly centered with generous breathing room
      octx.fillText(text, width / 2, height * 0.54);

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

          nextDots.push({
            ox: x + jx,
            oy: y + jy,
            baseRadius: step * 0.35 * (0.55 + lum * 0.45),
            isEdge: lum < 0.72,
            hover: 0,
          });
        }
      }
      dots = nextDots;
    };

    buildDots();
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) {
        buildDots();
        renderFrame();
      }
    });
    const ro = new ResizeObserver(() => {
      buildDots();
      renderFrame();
    });
    ro.observe(canvas);

    let glowAlpha = 0;

    const scheduleFrame = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active =
        pointer.x >= 0 && pointer.x <= width && pointer.y >= 0 && pointer.y <= height;
      scheduleFrame();
    };
    const onPointerLeave = () => {
      pointer.active = false;
      scheduleFrame();
    };

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

    const renderFrame = () => {
      rafId = 0;
      ctx.clearRect(0, 0, width, height);

      const hoverRadius = 140;
      let needsAnotherFrame = false;

      const targetGlow = !prefersReduced && pointer.active ? 1 : 0;
      const glowDiff = targetGlow - glowAlpha;
      if (Math.abs(glowDiff) > 0.005) {
        glowAlpha += glowDiff * 0.18;
        needsAnotherFrame = true;
      } else {
        glowAlpha = targetGlow;
      }

      if (glowAlpha > 0.01 && pointer.x >= -hoverRadius && pointer.y >= -hoverRadius) {
        const grad = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          0,
          pointer.x,
          pointer.y,
          hoverRadius * 1.45,
        );
        grad.addColorStop(0, `rgba(127, 208, 217, ${0.28 * glowAlpha})`);
        grad.addColorStop(0.5, `rgba(45, 212, 191, ${0.12 * glowAlpha})`);
        grad.addColorStop(1, 'rgba(127, 208, 217, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        if (!d) continue;

        let targetHover = 0;
        if (!prefersReduced && pointer.active) {
          const dx = d.ox - pointer.x;
          const dy = d.oy - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < hoverRadius) {
            targetHover = 1 - dist / hoverRadius;
          }
        }

        if (prefersReduced) {
          d.hover = targetHover;
        } else {
          const diff = targetHover - d.hover;
          if (Math.abs(diff) > 0.005) {
            d.hover += diff * 0.18;
            needsAnotherFrame = true;
          } else {
            d.hover = targetHover;
          }
        }

        const highlighted = d.hover > 0.08;
        ctx.beginPath();
        ctx.arc(d.ox, d.oy, d.baseRadius, 0, Math.PI * 2);
        ctx.fillStyle = highlighted ? warm : d.isEdge ? '#c9c4ba' : ink;
        ctx.globalAlpha = Math.min(1, (d.isEdge ? 0.65 : 0.92) + d.hover * 0.25);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (needsAnotherFrame) {
        scheduleFrame();
      }
    };

    renderFrame();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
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

      {/* Large always-visible halftone wordmark canvas */}
      <div className="relative h-[180px] w-full overflow-hidden sm:h-[240px] md:h-[290px] lg:h-[320px]">
        <canvas
          ref={canvasRef}
          aria-label="git history explorer"
          className="h-full w-full cursor-crosshair"
        />
      </div>
    </footer>
  );
}
