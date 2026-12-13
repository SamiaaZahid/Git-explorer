import type { CommitGraphLayout, CommitNode, GraphEdge } from '@git-explorer/shared';

const LANE_PALETTE = [
  '#7fd0d9', // brand cyan
  '#7fd99a', // ok green
  '#f7d35f', // warn gold
  '#6daafb', // info blue
  '#ff7e8b', // err coral
  '#c8a6ff', // violet
];

export function laneColor(colorIndex: number): string {
  return LANE_PALETTE[Math.abs(colorIndex) % LANE_PALETTE.length] ?? '#7fd0d9';
}

export const ROW_HEIGHT = 44;
export const LANE_WIDTH = 16;
export const LANE_PAD_X = 14;

export function laneX(lane: number): number {
  return LANE_PAD_X + lane * LANE_WIDTH;
}

export function rowY(row: number): number {
  return row * ROW_HEIGHT + ROW_HEIGHT / 2;
}

export function edgePath(edge: GraphEdge): string {
  const x1 = laneX(edge.fromLane);
  const y1 = rowY(edge.fromRow);
  const x2 = laneX(edge.toLane);
  const y2 = rowY(edge.toRow);

  if (x1 === x2) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  const midY = y1 + Math.min(20, (y2 - y1) * 0.45);
  return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
}

/**
 * Maps backend CommitGraphLayout into visible row coordinates for the currently
 * filtered commit list. Falls back cleanly when a commit is filtered.
 */
export function deriveEdges(
  commits: CommitNode[],
  layout: CommitGraphLayout | null,
): {
  laneBySha: Map<string, { lane: number; colorIndex: number }>;
  edges: GraphEdge[];
  maxLane: number;
} {
  const indexBySha = new Map<string, number>();
  commits.forEach((c, idx) => indexBySha.set(c.sha, idx));

  const laneBySha = new Map<string, { lane: number; colorIndex: number }>();
  if (layout) {
    for (const l of layout.lanes) {
      if (indexBySha.has(l.sha)) {
        laneBySha.set(l.sha, { lane: l.lane, colorIndex: l.colorIndex });
      }
    }
  }

  let maxLane = 0;
  for (const c of commits) {
    if (!laneBySha.has(c.sha)) {
      laneBySha.set(c.sha, { lane: 0, colorIndex: 0 });
    }
    const info = laneBySha.get(c.sha)!;
    if (info.lane > maxLane) maxLane = info.lane;
  }

  const edges: GraphEdge[] = [];
  if (layout) {
    for (const e of layout.edges) {
      const fromRow = indexBySha.get(e.fromSha);
      const toRow = indexBySha.get(e.toSha);
      if (fromRow !== undefined && toRow !== undefined && toRow > fromRow) {
        edges.push({
          ...e,
          fromRow,
          toRow,
        });
        if (e.fromLane > maxLane) maxLane = e.fromLane;
        if (e.toLane > maxLane) maxLane = e.toLane;
      }
    }
  } else {
    // Fallback linear edges if layout is not yet loaded
    for (let i = 0; i < commits.length - 1; i++) {
      const cur = commits[i];
      const next = commits[i + 1];
      if (cur && next && cur.parents.includes(next.sha)) {
        edges.push({
          fromSha: cur.sha,
          toSha: next.sha,
          fromRow: i,
          toRow: i + 1,
          fromLane: 0,
          toLane: 0,
          colorIndex: 0,
          isMergeEdge: cur.isMerge,
        });
      }
    }
  }

  return { laneBySha, edges, maxLane };
}

interface CommitGraphSvgProps {
  commits: CommitNode[];
  laneBySha: Map<string, { lane: number; colorIndex: number }>;
  edges: GraphEdge[];
  maxLane: number;
  selectedSha: string | null;
}

export function CommitGraphSvg({
  commits,
  laneBySha,
  edges,
  maxLane,
  selectedSha,
}: CommitGraphSvgProps) {
  const width = Math.max(36, LANE_PAD_X * 2 + (maxLane + 1) * LANE_WIDTH);
  const height = commits.length * ROW_HEIGHT;

  return (
    <svg
      width={width}
      height={height}
      className="pointer-events-none shrink-0 select-none"
      aria-hidden="true"
    >
      {/* Edges */}
      {edges.map((edge, idx) => (
        <path
          key={`${edge.fromSha}-${edge.toSha}-${idx}`}
          d={edgePath(edge)}
          fill="none"
          stroke={laneColor(edge.colorIndex)}
          strokeWidth={edge.isMergeEdge ? 1.5 : 1.75}
          strokeOpacity={edge.isMergeEdge ? 0.5 : 0.72}
          strokeDasharray={edge.isMergeEdge ? '3 3' : undefined}
        />
      ))}

      {/* Commit nodes */}
      {commits.map((c, row) => {
        const info = laneBySha.get(c.sha) ?? { lane: 0, colorIndex: 0 };
        const cx = laneX(info.lane);
        const cy = rowY(row);
        const color = laneColor(info.colorIndex);
        const isSelected = c.sha === selectedSha;

        return (
          <g key={c.sha}>
            {isSelected && (
              <circle
                cx={cx}
                cy={cy}
                r={7}
                fill={color}
                fillOpacity={0.22}
              />
            )}
            <circle
              cx={cx}
              cy={cy}
              r={isSelected ? 4.5 : c.isMerge ? 3.8 : 3.4}
              fill={c.isMerge ? 'var(--bg)' : color}
              stroke={color}
              strokeWidth={c.isMerge ? 2 : 1.5}
            />
          </g>
        );
      })}
    </svg>
  );
}
