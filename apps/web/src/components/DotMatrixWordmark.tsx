import { useEffect, useRef } from 'react';

interface Dot {
  ox: number;
  oy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heat: number;
  active: boolean;
}

export interface DotMatrixWordmarkProps {
  lines?: [string, string];
  backgroundColor?: string;
  dotColor?: string;
  accentColor?: string;
  holeRadius?: number;
  spread?: number;
  dotGap?: number;
  dotSize?: number;
  clipBottom?: number;
  twist?: number;
  maxScale?: number;
  className?: string;
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function lerpColor(base: [number, number, number], accent: [number, number, number], t: number): string {
  if (t <= 0.005) {
    return `rgb(${base[0]}, ${base[1]}, ${base[2]})`;
  }
  const r = Math.round(base[0] + (accent[0] - base[0]) * t);
  const g = Math.round(base[1] + (accent[1] - base[1]) * t);
  const b = Math.round(base[2] + (accent[2] - base[2]) * t);
  const alpha = 1 - 0.12 * t;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

export function DotMatrixWordmark({
  lines = ['Git history', 'explorer'],
  backgroundColor = '#090b0d',
  dotColor = '#e8e4d8',
  accentColor = '#5fd8e8',
  holeRadius = 12,
  spread = 2.4,
  dotGap = 2,
  dotSize,
  clipBottom = 0.14,
  twist = 0.25,
  maxScale = 1.85,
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

    const baseSize = dotSize ?? dotGap * 0.8;
    const outerInfluence = holeRadius * spread;
    const baseRgb = parseHex(dotColor);
    const accentRgb = parseHex(accentColor);

    let width = 0;
    let height = 0;
    let dpr = window.devicePixelRatio || 1;
    let dots: Dot[] = [];
    const activeIndices = new Set<number>();
    const pointer = { x: -9999, y: -9999, active: false };
    let rafId = 0;

    let prevDirty: { minX: number; minY: number; maxX: number; maxY: number } | null = null;

    const drawAllDots = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.fillStyle = dotColor;
      const half = baseSize / 2;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        if (!d) continue;
        ctx.fillRect(d.x - half, d.y - half, baseSize, baseSize);
      }
    };

    const buildDots = () => {
      const parent = canvas.parentElement;
      const rect = (parent ?? canvas).getBoundingClientRect();
      dpr = window.devicePixelRatio || 1;
      width = Math.max(1, Math.floor(rect.width));

      const off = document.createElement('canvas');
      const octx = off.getContext('2d');
      if (!octx) return;

      const refSize = 100;
      octx.font = `800 ${refSize}px "Host Grotesk", system-ui, -apple-system, sans-serif`;
      const m0 = octx.measureText(lines[0]).width;
      const m1 = octx.measureText(lines[1]).width;
      const maxMeasured = Math.max(m0, m1, 1);
      const fontSize = refSize * (width / maxMeasured);

      octx.font = `800 ${fontSize}px "Host Grotesk", system-ui, -apple-system, sans-serif`;
      const metrics = octx.measureText(lines[0]);
      const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.72;
      const lineHeight = fontSize * 0.9;
      const y1 = ascent + fontSize * 0.03;
      const y2 = y1 + lineHeight;

      height = Math.max(1, Math.ceil(y2 - fontSize * clipBottom));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));

      off.width = width;
      off.height = height;
      octx.fillStyle = '#000';
      octx.fillRect(0, 0, width, height);
      octx.fillStyle = '#fff';
      octx.font = `800 ${fontSize}px "Host Grotesk", system-ui, -apple-system, sans-serif`;
      octx.textAlign = 'left';
      octx.textBaseline = 'alphabetic';
      octx.fillText(lines[0], 0, y1);
      octx.fillText(lines[1], 0, y2);

      const img = octx.getImageData(0, 0, width, height).data;
      const nextDots: Dot[] = [];
      activeIndices.clear();
      prevDirty = null;

      for (let y = dotGap / 2; y < height; y += dotGap) {
        const iy = Math.floor(y);
        for (let x = dotGap / 2; x < width; x += dotGap) {
          const ix = Math.floor(x);
          const idx = (iy * width + ix) * 4;
          const lum = (img[idx] ?? 0) / 255;
          if (lum < 0.35) continue;

          nextDots.push({
            ox: x,
            oy: y,
            x,
            y,
            vx: 0,
            vy: 0,
            heat: 0,
            active: false,
          });
        }
      }

      dots = nextDots;
      drawAllDots();
    };

    const scheduleFrame = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const renderFrame = () => {
      rafId = 0;

      const maxHalf = (baseSize * maxScale) / 2 + 2;
      let dirtyMinX = Infinity;
      let dirtyMinY = Infinity;
      let dirtyMaxX = -Infinity;
      let dirtyMaxY = -Infinity;

      if (pointer.active && !prefersReduced) {
        const r = outerInfluence + maxHalf;
        dirtyMinX = pointer.x - r;
        dirtyMinY = pointer.y - r;
        dirtyMaxX = pointer.x + r;
        dirtyMaxY = pointer.y + r;

        // Activate dots in cursor influence
        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          if (!d) continue;
          const dx = d.ox - pointer.x;
          const dy = d.oy - pointer.y;
          if (dx * dx + dy * dy <= outerInfluence * outerInfluence) {
            d.active = true;
            activeIndices.add(i);
          }
        }
      }

      if (prevDirty) {
        dirtyMinX = Math.min(dirtyMinX, prevDirty.minX);
        dirtyMinY = Math.min(dirtyMinY, prevDirty.minY);
        dirtyMaxX = Math.max(dirtyMaxX, prevDirty.maxX);
        dirtyMaxY = Math.max(dirtyMaxY, prevDirty.maxY);
      }

      let anyMoving = false;
      const springStiffness = 0.14;
      const springDamping = 0.72;

      for (const i of activeIndices) {
        const d = dots[i];
        if (!d) continue;

        dirtyMinX = Math.min(dirtyMinX, d.x - maxHalf, d.ox - maxHalf);
        dirtyMinY = Math.min(dirtyMinY, d.y - maxHalf, d.oy - maxHalf);
        dirtyMaxX = Math.max(dirtyMaxX, d.x + maxHalf, d.ox + maxHalf);
        dirtyMaxY = Math.max(dirtyMaxY, d.y + maxHalf, d.oy + maxHalf);

        let tx = d.ox;
        let ty = d.oy;
        let targetHeat = 0;

        if (pointer.active && !prefersReduced) {
          const dx = d.ox - pointer.x;
          const dy = d.oy - pointer.y;
          const dist = Math.hypot(dx, dy);

          if (dist < outerInfluence) {
            const safeDist = Math.max(dist, 0.001);
            const t = 1 - dist / outerInfluence;
            const falloff = t * t * (3 - 2 * t);
            const theta = Math.atan2(dy, dx);

            // Squeeze outward from the hole radius with slight twist
            const minRadius = holeRadius + baseSize * maxScale * 0.5;
            const pushedDist =
              dist < minRadius
                ? minRadius + (minRadius - dist) * 0.25
                : dist + (minRadius - dist * 0.35) * falloff * 0.45;
            const finalDist = Math.max(pushedDist, minRadius);
            const rotAngle = theta + twist * falloff;

            tx = pointer.x + Math.cos(rotAngle) * finalDist;
            ty = pointer.y + Math.sin(rotAngle) * finalDist;
            targetHeat = falloff;

            if (dx === 0 && dy === 0) {
              tx = pointer.x + minRadius;
              ty = pointer.y;
            }
          }
        }

        if (prefersReduced) {
          d.x = d.ox;
          d.y = d.oy;
          d.vx = 0;
          d.vy = 0;
          d.heat = 0;
        } else {
          const ax = (tx - d.x) * springStiffness;
          const ay = (ty - d.y) * springStiffness;
          d.vx = (d.vx + ax) * springDamping;
          d.vy = (d.vy + ay) * springDamping;
          d.x += d.vx;
          d.y += d.vy;
          d.heat += (targetHeat - d.heat) * 0.22;

          // Guarantee no dot is ever visible inside the hole radius, even during fast mouse movement
          if (pointer.active) {
            const cdx = d.x - pointer.x;
            const cdy = d.y - pointer.y;
            const cdist = Math.hypot(cdx, cdy);
            const hardMin = holeRadius + (baseSize * (1 + (maxScale - 1) * d.heat)) * 0.5;
            if (cdist < hardMin) {
              const angle = cdist > 0.001 ? Math.atan2(cdy, cdx) : 0;
              d.x = pointer.x + Math.cos(angle) * hardMin;
              d.y = pointer.y + Math.sin(angle) * hardMin;
            }
          }
        }

        dirtyMinX = Math.min(dirtyMinX, d.x - maxHalf);
        dirtyMinY = Math.min(dirtyMinY, d.y - maxHalf);
        dirtyMaxX = Math.max(dirtyMaxX, d.x + maxHalf);
        dirtyMaxY = Math.max(dirtyMaxY, d.y + maxHalf);

        const settled =
          Math.abs(d.x - tx) < 0.03 &&
          Math.abs(d.y - ty) < 0.03 &&
          Math.abs(d.vx) < 0.03 &&
          Math.abs(d.vy) < 0.03 &&
          Math.abs(d.heat - targetHeat) < 0.005;

        if (settled) {
          d.x = tx;
          d.y = ty;
          d.vx = 0;
          d.vy = 0;
          d.heat = targetHeat;
          if (!pointer.active && targetHeat === 0 && tx === d.ox && ty === d.oy) {
            d.active = false;
            activeIndices.delete(i);
          }
        } else {
          anyMoving = true;
        }
      }

      if (!Number.isFinite(dirtyMinX)) {
        prevDirty = null;
        return;
      }

      // Convert dirty box to whole device pixels (works cleanly at 125% and 150% zoom)
      const devX0 = Math.max(0, Math.floor(dirtyMinX * dpr));
      const devY0 = Math.max(0, Math.floor(dirtyMinY * dpr));
      const devX1 = Math.min(canvas.width, Math.ceil(dirtyMaxX * dpr));
      const devY1 = Math.min(canvas.height, Math.ceil(dirtyMaxY * dpr));
      const devW = devX1 - devX0;
      const devH = devY1 - devY0;

      if (devW > 0 && devH > 0) {
        const cssX0 = devX0 / dpr;
        const cssY0 = devY0 / dpr;
        const cssX1 = devX1 / dpr;
        const cssY1 = devY1 / dpr;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(devX0, devY0, devW, devH);
        ctx.beginPath();
        ctx.rect(devX0, devY0, devW, devH);
        ctx.clip();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          if (!d) continue;

          const size = baseSize * (1 + (maxScale - 1) * d.heat);
          const half = size / 2;

          if (
            d.x + half < cssX0 ||
            d.x - half > cssX1 ||
            d.y + half < cssY0 ||
            d.y - half > cssY1
          ) {
            continue;
          }

          if (pointer.active && !prefersReduced) {
            const cdist = Math.hypot(d.x - pointer.x, d.y - pointer.y);
            if (cdist < holeRadius) continue;
          }

          ctx.fillStyle = lerpColor(baseRgb, accentRgb, d.heat);
          ctx.fillRect(d.x - half, d.y - half, size, size);
        }

        ctx.restore();
      }

      if (pointer.active && !prefersReduced) {
        const r = outerInfluence + maxHalf;
        prevDirty = {
          minX: pointer.x - r,
          minY: pointer.y - r,
          maxX: pointer.x + r,
          maxY: pointer.y + r,
        };
      } else {
        prevDirty = anyMoving
          ? { minX: dirtyMinX, minY: dirtyMinY, maxX: dirtyMaxX, maxY: dirtyMaxY }
          : null;
      }

      if (anyMoving) {
        scheduleFrame();
      }
    };

    buildDots();

    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) {
        buildDots();
      }
    });

    const ro = new ResizeObserver(() => {
      buildDots();
    });
    if (canvas.parentElement) {
      ro.observe(canvas.parentElement);
    }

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
  }, [
    lines,
    backgroundColor,
    dotColor,
    accentColor,
    holeRadius,
    spread,
    dotGap,
    dotSize,
    clipBottom,
    twist,
    maxScale,
  ]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`${lines[0]} ${lines[1]}`}
      className={`block w-full touch-none ${className}`}
    />
  );
}
