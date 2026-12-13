import { useEffect, useRef } from 'react';

// Tuning constants for the dot-matrix wordmark
export const DOT_GAP = 5; // Grid spacing in CSS px (uses 4 on narrow screens < 640px)
export const DOT_GAP_MOBILE = 4;
export const DOT_RADIUS_RATIO = 0.34; // Dot radius as a fraction of DOT_GAP
export const SWIRL_STRENGTH = 0.65; // Rotational swirl angle (radians) at cursor center
export const RADIAL_PUSH = 14; // Radial outward displacement (px) at cursor center
export const EFFECT_RADIUS = 125; // Cursor influence radius (px)
export const RING_RADIUS = 26; // Crisp cyan cursor ring radius (px)
export const SPRING_STIFFNESS = 0.16; // Spring return stiffness
export const SPRING_DAMPING = 0.72; // Velocity damping (0-1, lower = less bounce)

interface Dot {
  ox: number;
  oy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  heat: number;
}

interface DotMatrixWordmarkProps {
  text?: string;
  backgroundColor?: string;
  className?: string;
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function getDotColor(heat: number): string {
  if (heat <= 0.01) return '#e5e7eb';
  // Smoothly transition from off-white (#e5e7eb) -> cyan (#22d3ee) -> ice-blue (#a5f3fc)
  if (heat < 0.55) {
    const t = heat / 0.55;
    const r = lerpChannel(229, 34, t);
    const g = lerpChannel(231, 211, t);
    const b = lerpChannel(235, 238, t);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const t = (heat - 0.55) / 0.45;
  const r = lerpChannel(34, 165, t);
  const g = lerpChannel(211, 243, t);
  const b = lerpChannel(238, 252, t);
  return `rgb(${r}, ${g}, ${b})`;
}

export function DotMatrixWordmark({
  text = 'git history explorer',
  backgroundColor = '#090b0d',
  className = '',
}: DotMatrixWordmarkProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

      const off = document.createElement('canvas');
      off.width = width;
      off.height = height;
      const octx = off.getContext('2d');
      if (!octx) return;

      const refSize = 100;
      octx.font = `800 ${refSize}px "Host Grotesk", system-ui, -apple-system, sans-serif`;
      const measured = octx.measureText(text).width;
      const targetWidth = width * 0.99;
      const fontSize = measured > 0 ? refSize * (targetWidth / measured) : Math.max(40, width * 0.12);

      octx.fillStyle = '#000';
      octx.fillRect(0, 0, width, height);
      octx.fillStyle = '#fff';
      octx.font = `800 ${fontSize}px "Host Grotesk", system-ui, -apple-system, sans-serif`;
      octx.textAlign = 'center';
      octx.textBaseline = 'alphabetic';

      // Position baseline so the bottom of the letters clips cleanly at the footer bottom edge
      const baselineY = height + fontSize * 0.035;
      octx.fillText(text, width / 2, baselineY);

      const img = octx.getImageData(0, 0, width, height).data;
      const step = width < 640 ? DOT_GAP_MOBILE : DOT_GAP;
      const nextDots: Dot[] = [];

      for (let y = step / 2; y < height; y += step) {
        for (let x = step / 2; x < width; x += step) {
          const ix = Math.floor(x);
          const iy = Math.floor(y);
          const idx = (iy * width + ix) * 4;
          const lum = (img[idx] ?? 0) / 255;
          if (lum < 0.22) continue;

          nextDots.push({
            ox: x,
            oy: y,
            x,
            y,
            vx: 0,
            vy: 0,
            baseRadius: step * DOT_RADIUS_RATIO * (0.65 + lum * 0.35),
            heat: 0,
          });
        }
      }

      dots = nextDots;
    };

    const scheduleFrame = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const renderFrame = () => {
      rafId = 0;

      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, width, height);

      let needsAnotherFrame = false;

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        if (!d) continue;

        let tx = d.ox;
        let ty = d.oy;
        let targetHeat = 0;

        if (!prefersReduced && pointer.active) {
          const dx = d.ox - pointer.x;
          const dy = d.oy - pointer.y;
          const dist = Math.hypot(dx, dy);

          if (dist < EFFECT_RADIUS) {
            const u = 1 - dist / EFFECT_RADIUS;
            const falloff = u * u * (3 - 2 * u);
            const theta = Math.atan2(dy, dx);
            const rotAngle = theta + SWIRL_STRENGTH * falloff;
            const pushedDist = dist + RADIAL_PUSH * falloff;

            tx = pointer.x + Math.cos(rotAngle) * pushedDist;
            ty = pointer.y + Math.sin(rotAngle) * pushedDist;
            targetHeat = falloff;
          }
        }

        if (prefersReduced) {
          d.x = d.ox;
          d.y = d.oy;
          d.vx = 0;
          d.vy = 0;
          d.heat = pointer.active ? targetHeat : 0;
        } else {
          const ax = (tx - d.x) * SPRING_STIFFNESS;
          const ay = (ty - d.y) * SPRING_STIFFNESS;
          d.vx = (d.vx + ax) * SPRING_DAMPING;
          d.vy = (d.vy + ay) * SPRING_DAMPING;
          d.x += d.vx;
          d.y += d.vy;
          d.heat += (targetHeat - d.heat) * 0.2;

          const moving =
            Math.abs(d.x - tx) > 0.04 ||
            Math.abs(d.y - ty) > 0.04 ||
            Math.abs(d.vx) > 0.04 ||
            Math.abs(d.vy) > 0.04 ||
            Math.abs(d.heat - targetHeat) > 0.005;

          if (moving) {
            needsAnotherFrame = true;
          } else {
            d.x = tx;
            d.y = ty;
            d.vx = 0;
            d.vy = 0;
            d.heat = targetHeat;
          }
        }

        ctx.beginPath();
        ctx.arc(d.x, d.y, d.baseRadius, 0, Math.PI * 2);
        ctx.fillStyle = getDotColor(d.heat);
        ctx.fill();
      }

      // Crisp cyan/ice-blue ring centered on cursor
      if (!prefersReduced && pointer.active) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, RING_RADIUS, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, RING_RADIUS - 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(165, 243, 252, 0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      if (needsAnotherFrame) {
        scheduleFrame();
      }
    };

    buildDots();
    renderFrame();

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

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      pointer.x = x;
      pointer.y = y;
      pointer.active = x >= 0 && x <= width && y >= 0 && y <= height;
      scheduleFrame();
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointer(e.clientX, e.clientY);
    };

    const onPointerDown = (e: PointerEvent) => {
      updatePointer(e.clientX, e.clientY);
    };

    const onPointerLeave = () => {
      pointer.active = false;
      scheduleFrame();
    };

    const onTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) updatePointer(touch.clientX, touch.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) updatePointer(touch.clientX, touch.clientY);
    };

    const onTouchEnd = () => {
      pointer.active = false;
      scheduleFrame();
    };

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('pointercancel', onPointerLeave);
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: true });
    canvas.addEventListener('touchend', onTouchEnd);
    canvas.addEventListener('touchcancel', onTouchEnd);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointercancel', onPointerLeave);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [text, backgroundColor]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={text}
      className={`h-full w-full cursor-crosshair touch-none ${className}`}
    />
  );
}
