import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Crosshair,
  FolderGit2,
  Maximize2,
  MessageSquareText,
  Minus,
  Plus,
} from 'lucide-react';
import type { DependencyEdge, DependencyGraph, DependencyNode } from '@git-explorer/shared';
import { api } from '../lib/api';
import { EASE_OUT_EXPO } from '../lib/motion';
import { Loader } from '../components/Shell';

interface ModulesProps {
  repoId: string;
  onAskAboutModule: (modulePath: string) => void;
}

interface PositionedNode {
  node: DependencyNode;
  x: number;
  y: number;
  layer: number;
}

function getPackagePrefix(filePath: string): string {
  const parts = filePath.split('/').filter(Boolean);
  if (parts.length <= 1) return 'root';
  if (parts.length >= 2 && (parts[0] === 'apps' || parts[0] === 'packages')) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts.slice(0, -1).join('/');
}

function computeDagLayout(nodes: DependencyNode[], edges: DependencyEdge[]) {
  // Cap visible graph to top 42 most connected nodes for crisp interactive clarity
  const topNodes = [...nodes]
    .sort((a, b) => b.inDegree + b.outDegree - (a.inDegree + a.outDegree) || b.commitCount - a.commitCount)
    .slice(0, 42);

  const nodeSet = new Set(topNodes.map((n) => n.id));
  const visibleEdges = edges.filter((e) => nodeSet.has(e.source) && nodeSet.has(e.target));

  // Build adjacency list
  const adj = new Map<string, string[]>();
  topNodes.forEach((n) => adj.set(n.id, []));
  visibleEdges.forEach((e) => {
    adj.get(e.source)?.push(e.target);
  });

  const layerMap = new Map<string, number>();
  topNodes.forEach((n) => {
    if (n.inDegree === 0) layerMap.set(n.id, 0);
  });

  // Fallback seed if all nodes are in a cycle and none have inDegree === 0
  if (layerMap.size === 0 && topNodes[0]) {
    layerMap.set(topNodes[0].id, 0);
  }

  for (let pass = 0; pass < 6; pass++) {
    for (const e of visibleEdges) {
      const srcL = layerMap.get(e.source) ?? 0;
      const tgtL = layerMap.get(e.target) ?? 0;
      if (srcL + 1 > tgtL && srcL < 6) {
        layerMap.set(e.target, srcL + 1);
      }
    }
  }

  const buckets = new Map<number, DependencyNode[]>();
  topNodes.forEach((n) => {
    const l = layerMap.get(n.id) ?? 0;
    const arr = buckets.get(l) ?? [];
    arr.push(n);
    buckets.set(l, arr);
  });

  // Sort nodes within each layer by package/directory so multi-package repos group cleanly
  for (const [, arr] of buckets) {
    arr.sort((a, b) => {
      const pkgA = getPackagePrefix(a.path);
      const pkgB = getPackagePrefix(b.path);
      if (pkgA !== pkgB) return pkgA.localeCompare(pkgB);
      return b.inDegree + b.outDegree - (a.inDegree + a.outDegree);
    });
  }

  const positioned = new Map<string, PositionedNode>();
  const colWidth = 236;
  const rowHeight = 76;
  const maxRowsPerSubCol = 7;

  const sortedLayers = [...buckets.keys()].sort((a, b) => a - b);
  let currentCol = 0;
  sortedLayers.forEach((layer) => {
    const colNodes = buckets.get(layer) ?? [];
    const subColCount = Math.max(1, Math.ceil(colNodes.length / maxRowsPerSubCol));

    for (let sc = 0; sc < subColCount; sc++) {
      const slice = colNodes.slice(sc * maxRowsPerSubCol, (sc + 1) * maxRowsPerSubCol);
      const totalH = slice.length * rowHeight;
      slice.forEach((node, rowIdx) => {
        positioned.set(node.id, {
          node,
          x: 64 + (currentCol + sc) * colWidth,
          y: 260 - totalH / 2 + rowIdx * rowHeight,
          layer,
        });
      });
    }
    currentCol += subColCount;
  });

  // Cycle edge detection (target -> source reachable)
  const cycleEdges = new Set<string>();
  const canReach = (start: string, target: string): boolean => {
    const visited = new Set<string>();
    const stack = [start];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (cur === target) return true;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) stack.push(nxt);
      }
    }
    return false;
  };

  for (const e of visibleEdges) {
    if (canReach(e.target, e.source)) {
      cycleEdges.add(`${e.source}->${e.target}`);
    }
  }

  return { topNodes, visibleEdges, positioned, cycleEdges };
}

function computeBlastRadius(startId: string, edges: DependencyEdge[]): Map<string, number> {
  // Downstream dependents: who imports startId (reverse edges: target === cur => source)
  const rev = new Map<string, string[]>();
  for (const e of edges) {
    const arr = rev.get(e.target) ?? [];
    arr.push(e.source);
    rev.set(e.target, arr);
  }

  const depths = new Map<string, number>();
  const queue: Array<{ id: string; depth: number }> = [{ id: startId, depth: 0 }];
  depths.set(startId, 0);

  while (queue.length > 0) {
    const { id, depth } = queue.shift()!;
    for (const dependent of rev.get(id) ?? []) {
      if (!depths.has(dependent)) {
        depths.set(dependent, depth + 1);
        queue.push({ id: dependent, depth: depth + 1 });
      }
    }
  }

  return depths;
}

export function Modules({ repoId, onAskAboutModule }: ModulesProps) {
  const [graph, setGraph] = useState<DependencyGraph | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [blastMode, setBlastMode] = useState(false);
  const [hoveredEdge, setHoveredEdge] = useState<{
    edge: DependencyEdge;
    x: number;
    y: number;
  } | null>(null);

  const [view, setView] = useState({ x: 40, y: 80, zoom: 0.92 });
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    sx: number;
    sy: number;
    px: number;
    py: number;
  }>({
    active: false,
    moved: false,
    sx: 0,
    sy: 0,
    px: 0,
    py: 0,
  });

  const canvasRef = useRef<HTMLDivElement | null>(null);

  const zoomAtPoint = (nextZoomRaw: number, clientX?: number, clientY?: number) => {
    const el = canvasRef.current;
    setView((prev) => {
      const nextZoom = Math.round(Math.min(2, Math.max(0.25, nextZoomRaw)) * 1000) / 1000;
      if (nextZoom === prev.zoom) return prev;

      if (!el) {
        return { ...prev, zoom: nextZoom };
      }

      const rect = el.getBoundingClientRect();
      const cx = clientX !== undefined ? clientX - rect.left : rect.width / 2;
      const cy = clientY !== undefined ? clientY - rect.top : rect.height / 2;
      const wx = (cx - prev.x) / prev.zoom;
      const wy = (cy - prev.y) / prev.zoom;

      return {
        x: cx - wx * nextZoom,
        y: cy - wy * nextZoom,
        zoom: nextZoom,
      };
    });
  };

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      // Intercept wheel & pinch-to-zoom inside the graph canvas so the browser window never zooms
      e.preventDefault();
      e.stopPropagation();
      const rawDelta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const clampedDelta = Math.max(-120, Math.min(120, rawDelta));
      const factor = e.ctrlKey || e.metaKey ? 0.0036 : 0.0014;
      setView((prev) => {
        const nextZoom =
          Math.round(Math.min(2, Math.max(0.25, prev.zoom - clampedDelta * factor)) * 1000) / 1000;
        if (nextZoom === prev.zoom) return prev;
        const rect = el.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const wx = (cx - prev.x) / prev.zoom;
        const wy = (cy - prev.y) / prev.zoom;
        return {
          x: cx - wx * nextZoom,
          y: cy - wy * nextZoom,
          zoom: nextZoom,
        };
      });
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [loading, graph]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSelectedId(null);
    api
      .getDependencies(repoId)
      .then((res) => {
        if (cancelled) return;
        setGraph(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repoId]);

  const layout = useMemo(() => {
    if (!graph) return null;
    return computeDagLayout(graph.nodes, graph.edges);
  }, [graph]);

  const blastDepths = useMemo(() => {
    if (!selectedId || !graph) return new Map<string, number>();
    return computeBlastRadius(selectedId, graph.edges);
  }, [selectedId, graph]);

  const selectedNode = useMemo(
    () => graph?.nodes.find((n) => n.id === selectedId) ?? null,
    [graph, selectedId],
  );

  const dependsOn = useMemo(() => {
    if (!selectedId || !graph) return [];
    return graph.edges.filter((e) => e.source === selectedId);
  }, [graph, selectedId]);

  const dependedOnBy = useMemo(() => {
    if (!selectedId || !graph) return [];
    return graph.edges.filter((e) => e.target === selectedId);
  }, [graph, selectedId]);

  if (loading) {
    return (
      <div className="h-[calc(100vh-56px)]">
        <Loader compact label="Building module dependency graph…" />
      </div>
    );
  }

  if (!graph || !layout || layout.topNodes.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
        className="flex h-[calc(100vh-56px)] flex-col items-center justify-center px-6 text-center"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
          <FolderGit2 className="h-6 w-6 text-[var(--ink-3)]" />
        </div>
        <p className="mt-3 text-[14px] font-medium text-[var(--ink)]">
          No static import edges detected
        </p>
        <p className="mt-1 max-w-[360px] text-[12.5px] text-[var(--ink-3)]">
          Supports TypeScript, JavaScript, Python, and Java import resolution.
        </p>
      </motion.div>
    );
  }

  const isSingleNode = layout.topNodes.length === 1 && layout.visibleEdges.length === 0;

  return (
    <div className="flex h-[calc(100vh-56px)] min-h-[540px] flex-col lg:flex-row">
      {/* Interactive Dot-Grid DAG Canvas */}
      <div
        ref={canvasRef}
        data-lenis-prevent
        className={`relative min-h-[380px] flex-1 overflow-hidden bg-[var(--bg)] ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{
          backgroundImage: 'radial-gradient(var(--line-2) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
          backgroundPosition: `${view.x}px ${view.y}px`,
          touchAction: 'none',
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          setIsDragging(true);
          dragRef.current = {
            active: true,
            moved: false,
            sx: e.clientX,
            sy: e.clientY,
            px: view.x,
            py: view.y,
          };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.sx;
          const dy = e.clientY - dragRef.current.sy;
          if (!dragRef.current.moved && Math.hypot(dx, dy) > 4) {
            dragRef.current.moved = true;
          }
          setView((prev) => ({
            ...prev,
            x: dragRef.current.px + dx,
            y: dragRef.current.py + dy,
          }));
        }}
        onPointerUp={() => {
          const wasClick = dragRef.current.active && !dragRef.current.moved;
          dragRef.current.active = false;
          setIsDragging(false);
          if (wasClick) {
            setSelectedId(null);
          }
        }}
        onPointerLeave={() => {
          if (dragRef.current.active) {
            dragRef.current.active = false;
            setIsDragging(false);
          }
        }}
      >
        {/* Top-left controls */}
        <div className="absolute left-4 top-4 z-20 flex flex-wrap items-center gap-2">
          {selectedId && (
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="press inline-flex items-center gap-1.5 rounded-full border border-[var(--line-2)] bg-[var(--surface)]/95 px-3 py-1.5 text-[12px] font-medium text-[var(--ink)] shadow-xs backdrop-blur-md hover:border-[var(--brand)]"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[var(--brand)]" />
              All modules
            </button>
          )}

          <button
            type="button"
            onClick={() => setBlastMode((v) => !v)}
            className={`press inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium shadow-xs backdrop-blur-md transition-colors ${blastMode
              ? 'border-[var(--line-2)] bg-[var(--surface-2)] text-[var(--warn)]'
              : 'border-[var(--line)] bg-[var(--surface)]/80 text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Blast radius {blastMode ? 'ON' : 'OFF'}
          </button>

          <span className="rounded-full border border-[var(--line)] bg-[var(--surface)]/90 px-3 py-1.5 font-mono text-[11px] text-[var(--ink-3)]">
            {graph.nodes.length} files · {graph.edges.length} edges
          </span>
        </div>

        {/* Bottom-left legend + interaction helper */}
        <div className="absolute bottom-4 left-4 z-20 hidden flex-wrap items-center gap-2 sm:flex">
          <div className="flex items-center gap-3 rounded-full border border-[var(--line)] bg-[var(--surface)]/90 px-3.5 py-1.5 font-mono text-[11px] text-[var(--ink-2)]">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--brand)]" /> depends on
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--ok)]" /> depended on by
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-3 border-t border-dashed border-[var(--err)]" /> cycle
            </span>
          </div>
          <span className="rounded-full border border-[var(--line)] bg-[var(--surface)]/80 px-3 py-1.5 font-mono text-[10.5px] text-[var(--ink-3)] backdrop-blur-md">
            Scroll to zoom · drag to pan · click a module
          </span>
        </div>

        {/* Zoom pill */}
        <div className="absolute bottom-4 right-4 z-20 flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1 shadow-xs">
          <button
            type="button"
            onClick={() => zoomAtPoint(view.zoom - 0.12)}
            aria-label="Zoom out"
            className="press rounded-full p-1 text-[var(--ink-2)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center font-mono text-[11px] text-[var(--ink-2)] tabular-nums">
            {Math.round(view.zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => zoomAtPoint(view.zoom + 0.12)}
            aria-label="Zoom in"
            className="press rounded-full p-1 text-[var(--ink-2)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView({ x: 40, y: 80, zoom: 0.92 })}
            aria-label="Reset view"
            className="press rounded-full p-1 text-[var(--ink-2)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Transformed DAG Stage */}
        {isSingleNode ? (
          <div className="flex h-full w-full flex-col items-center justify-center p-6">
            {(() => {
              const single = layout.topNodes[0]!;
              const fileName = single.path.split('/').pop() ?? single.path;
              const pkg = getPackagePrefix(single.path);
              return (
                <div className="flex flex-col items-center gap-3 text-center">
                  <button
                    type="button"
                    onClick={() => setSelectedId(single.id)}
                    className="press material flex min-w-[220px] items-center justify-between gap-3 rounded-xl border border-[var(--line-2)] px-4 py-3 text-left shadow-[var(--shadow-card)] ring-1 ring-[var(--line-2)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono text-[10px] text-[var(--brand)]">
                        {pkg}
                      </div>
                      <div className="truncate font-mono text-[12.5px] font-medium text-[var(--ink)]">
                        {fileName}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-3)]">
                        {single.commitCount} commits · 0 edges
                      </div>
                    </div>
                  </button>
                  <p className="max-w-[300px] text-[12px] text-[var(--ink-3)]">
                    Single-file repository — no inter-module import edges to map.
                  </p>
                </div>
              );
            })()}
          </div>
        ) : (
        <motion.div
          className="origin-top-left will-change-transform"
          style={{ transformOrigin: '0 0' }}
          animate={{
            x: view.x,
            y: view.y,
            scale: view.zoom,
          }}
          transition={
            isDragging
              ? { duration: 0 }
              : { type: 'spring', stiffness: 380, damping: 34, mass: 0.55 }
          }
        >
          <svg
            width={1800}
            height={1400}
            className="overflow-visible"
            style={{ pointerEvents: 'none' }}
          >
                  {layout.visibleEdges.map((edge, idx) => {
                    const from = layout.positioned.get(edge.source);
                    const to = layout.positioned.get(edge.target);
                    if (!from || !to) return null;

                    const x1 = from.x + 184;
                    const y1 = from.y + 27;
                    const x2 = to.x;
                    const y2 = to.y + 27;
                    const mx = (x1 + x2) / 2;
                    const d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;

                    const isCycle = layout.cycleEdges.has(`${edge.source}->${edge.target}`);
                    const isOut = edge.source === selectedId;
                    const isIn = edge.target === selectedId;
                    const isBlast =
                      blastMode && blastDepths.has(edge.source) && blastDepths.has(edge.target);
                    const isHighlighted = isOut || isIn || isBlast;

              const stroke = isCycle
                ? 'var(--err)'
                : isOut
                  ? 'var(--brand)'
                  : isBlast
                    ? 'var(--warn)'
                    : isIn
                      ? 'var(--ok)'
                      : 'var(--line-2)';
              const opacity =
                isHighlighted || isCycle ? 0.96 : selectedId ? 0.14 : 0.6;

                    return (
                      <g key={`${edge.source}-${edge.target}-${idx}`} style={{ pointerEvents: 'stroke' }}>
                        <path
                          d={d}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={12}
                          onMouseEnter={() =>
                            setHoveredEdge({ edge, x: (x1 + x2) / 2, y: (y1 + y2) / 2 })
                          }
                          onMouseLeave={() => setHoveredEdge(null)}
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={isHighlighted ? 2.4 : 1.3}
                          strokeOpacity={opacity}
                          strokeDasharray={isCycle ? '5 4' : undefined}
                          style={{
                            filter: isHighlighted ? `drop-shadow(0 0 6px ${stroke})` : undefined,
                            transition:
                              'stroke-opacity 220ms ease, stroke-width 220ms ease, filter 220ms ease',
                          }}
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Nodes */}
                {layout.topNodes.map((node) => {
                  const pos = layout.positioned.get(node.id);
                  if (!pos) return null;

                  const isSelected = node.id === selectedId;
                  const depth = blastDepths.get(node.id);
                  const inBlast = blastMode && depth !== undefined && depth > 0;
                  const isDep = dependsOn.some((e) => e.target === node.id);
                  const isDependent = dependedOnBy.some((e) => e.source === node.id);
                  const isConnected = isDep || isDependent || inBlast;
                  const isDimmed = Boolean(selectedId) && !isSelected && !isConnected;

                  const glowColor = isSelected
                    ? 'var(--brand)'
                    : inBlast
                      ? 'var(--warn)'
                      : isDep
                        ? 'var(--brand)'
                        : isDependent
                          ? 'var(--ok)'
                          : null;

                  const fileName = node.path.split('/').pop() ?? node.path;
                  const pkg = getPackagePrefix(node.path);

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedId(node.id)}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  borderColor: isSelected ? 'rgba(255, 255, 255, 0.72)' : (glowColor ?? undefined),
                  boxShadow: glowColor
                    ? isSelected
                      ? `0 0 24px color-mix(in srgb, ${glowColor} 52%, transparent), 0 8px 24px rgba(0, 0, 0, 0.45)`
                      : `0 0 14px color-mix(in srgb, ${glowColor} 32%, transparent)`
                    : undefined,
                }}
                className={`press absolute flex h-[54px] w-[184px] items-center justify-between gap-2 rounded-xl border px-3 text-left shadow-xs backdrop-blur-sm transition-all duration-200 ${
                  isSelected
                    ? 'z-20 bg-[#14171a] ring-1 ring-white/40'
                    : isConnected
                      ? 'z-10 bg-[var(--surface)]/95 ring-1 ring-[var(--line-2)]'
                      : isDimmed
                        ? 'border-[var(--line)] bg-[var(--surface)]/85 opacity-[0.32] hover:border-[var(--line-2)] hover:opacity-80'
                        : 'border-[var(--line)] bg-[var(--surface)]/92 hover:border-[var(--line-2)]'
                    }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`truncate font-mono text-[9.5px] ${
                        isSelected ? 'text-white/70' : 'text-[var(--ink-2)]'
                      }`}
                    >
                      {pkg}
                    </div>
                    <div
                      className={`truncate font-mono text-[11.5px] font-medium ${
                        isSelected ? 'text-white' : 'text-[var(--ink)]'
                      }`}
                    >
                      {fileName}
                    </div>
                    <div
                      className={`font-mono text-[9.5px] ${
                        isSelected ? 'text-white/70' : 'text-[var(--ink-2)]'
                      }`}
                    >
                      in:{node.inDegree} · out:{node.outDegree}
                    </div>
                  </div>
                  {inBlast && (
                    <span className="shrink-0 rounded bg-[var(--warn)]/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--warn)]">
                      d{depth}
                    </span>
                  )}
                </button>
              );
            })}

              {/* Hover edge evidence popover */}
              {hoveredEdge && (
                <div
                  style={{ left: `${hoveredEdge.x}px`, top: `${hoveredEdge.y - 36}px` }}
                  className="pointer-events-none absolute z-30 -translate-x-1/2 rounded-lg border border-[var(--line-2)] bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ink)] shadow-lg"
                >
                  <div className="text-[var(--brand)]">{hoveredEdge.edge.kind}</div>
                  <div className="text-[10px] text-[var(--ink-2)]">{hoveredEdge.edge.specifier}</div>
                </div>
              )}
          </motion.div>
        )}
      </div>

            {/* Right: 400px ModulePanel */}
            <aside className="flex h-full w-full shrink-0 flex-col overflow-hidden border-l border-[var(--line)] bg-[var(--surface)] lg:w-[400px]">
              <AnimatePresence mode="wait">
                {selectedNode ? (
                  <motion.div
                    key={selectedNode.id}
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                    className="flex min-h-0 flex-1 flex-col"
                  >
                    <div className="border-b border-[var(--line)] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10.5px] uppercase text-[var(--brand)]">
                          {selectedNode.language}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAskAboutModule(selectedNode.path)}
                          className="press inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface-2)]/80 px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink)] hover:border-[var(--line-2)]"
                        >
                          <MessageSquareText className="h-3 w-3 text-[var(--brand)]" />
                          Ask module
                        </button>
                      </div>
                      <h3 className="mt-2.5 break-all font-mono text-[13px] font-semibold text-[var(--ink)]">
                        {selectedNode.path}
                      </h3>
                      <p className="mt-1.5 text-[12.5px] leading-[19px] text-[var(--ink-2)]">
                        Touched in {selectedNode.commitCount} commits. Imports {selectedNode.outDegree}{' '}
                        modules and is imported by {selectedNode.inDegree} downstream files.
                      </p>
                    </div>

                    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
                      {/* Blast radius depth list */}
                      <div>
                        <div className="mb-2 flex items-center justify-between">
                          <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
                            Blast Radius ({Math.max(0, blastDepths.size - 1)} downstream)
                          </span>
                          {blastDepths.size > 4 && (
                            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[var(--warn)]">
                              <AlertTriangle className="h-3 w-3" />
                              High fan-in
                            </span>
                          )}
                        </div>
                        {blastDepths.size <= 1 ? (
                          <p className="text-[12px] text-[var(--ink-3)]">No downstream dependents.</p>
                        ) : (
                          <div className="space-y-1">
                            {[...blastDepths.entries()]
                              .filter(([, d]) => d > 0)
                              .sort((a, b) => a[1] - b[1])
                              .slice(0, 12)
                              .map(([id, d]) => (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => setSelectedId(id)}
                                  className="row-pill flex w-full items-center justify-between px-2 py-1 text-left"
                                >
                                  <span className="truncate font-mono text-[11px] text-[var(--ink)]">
                                    {id}
                                  </span>
                                  <span className="ml-2 shrink-0 rounded bg-[var(--warn)]/15 px-1.5 py-0.5 font-mono text-[10px] text-[var(--warn)]">
                                    depth {d}
                                  </span>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>

                      {/* Depends on */}
                      <div>
                        <div className="mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
                          <ArrowUpRight className="h-3 w-3 text-[var(--brand)]" />
                          Depends on ({dependsOn.length})
                        </div>
                        <div className="space-y-1">
                          {dependsOn.map((e, idx) => (
                            <button
                              key={`${e.target}-${idx}`}
                              type="button"
                              onClick={() => setSelectedId(e.target)}
                              className="row-pill flex w-full items-center justify-between px-2 py-1 text-left font-mono text-[11px] text-[var(--ink-2)] hover:text-[var(--ink)]"
                            >
                              <span className="truncate">{e.target}</span>
                              <span className="ml-2 shrink-0 text-[10px] text-[var(--ink-3)]">
                                {e.kind}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                {/* Depended on by */}
                <div>
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
                    <ArrowDownLeft className="h-3 w-3 text-[var(--ok)]" />
                    Depended on by ({dependedOnBy.length})
                  </div>
                  <div className="space-y-1">
                    {dependedOnBy.map((e, idx) => (
                      <button
                        key={`${e.source}-${idx}`}
                        type="button"
                        onClick={() => setSelectedId(e.source)}
                        className="row-pill flex w-full items-center justify-between px-2 py-1 text-left font-mono text-[11px] text-[var(--ink-2)] hover:text-[var(--ink)]"
                      >
                        <span className="truncate">{e.source}</span>
                        <span className="ml-2 shrink-0 text-[10px] text-[var(--ink-3)]">
                          {e.kind}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="empty-module-panel"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="p-4 text-[13px] text-[var(--ink-3)]"
            >
              Click any module node to inspect its dependencies and blast radius.
            </motion.div>
          )}
        </AnimatePresence>
      </aside>
    </div>
  );
}
