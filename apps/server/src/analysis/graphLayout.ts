import type { CommitGraphLayout, CommitNode, GraphEdge, GraphLane } from '@git-explorer/shared';

export function computeCommitGraphLayout(commits: CommitNode[]): CommitGraphLayout {
  const shaToRow = new Map<string, number>();
  commits.forEach((c, idx) => {
    shaToRow.set(c.sha, idx);
  });

  // Active columns tracking which SHA is expected next in each lane
  const activeLanes: Array<string | null> = [];
  const shaToLane = new Map<string, number>();
  const lanes: GraphLane[] = [];
  const edges: GraphEdge[] = [];
  let maxLanes = 0;

  const allocLane = (preferredIdx?: number): number => {
    if (preferredIdx !== undefined && activeLanes[preferredIdx] === null) {
      return preferredIdx;
    }
    const emptyIdx = activeLanes.findIndex((s) => s === null);
    if (emptyIdx !== -1) return emptyIdx;
    activeLanes.push(null);
    return activeLanes.length - 1;
  };

  for (let row = 0; row < commits.length; row++) {
    const commit = commits[row];
    if (!commit) continue;

    // Find all lanes currently pointing to this commit
    const matchingLanes: number[] = [];
    for (let i = 0; i < activeLanes.length; i++) {
      if (activeLanes[i] === commit.sha) {
        matchingLanes.push(i);
      }
    }

    let lane: number;
    if (matchingLanes.length > 0 && matchingLanes[0] !== undefined) {
      lane = matchingLanes[0];
      // Collapse any duplicate lanes pointing to the same commit
      for (let i = 1; i < matchingLanes.length; i++) {
        const dup = matchingLanes[i];
        if (dup !== undefined) activeLanes[dup] = null;
      }
    } else {
      lane = allocLane();
    }

    shaToLane.set(commit.sha, lane);
    lanes.push({
      sha: commit.sha,
      row,
      lane,
      colorIndex: lane % 8,
    });

    // Advance lane expectations to parents
    const firstParent = commit.parents[0];
    if (firstParent && shaToRow.has(firstParent)) {
      // Check if another lane already tracks firstParent
      const existingFirstParentLane = activeLanes.findIndex(
        (s, idx) => idx !== lane && s === firstParent,
      );
      if (existingFirstParentLane !== -1) {
        activeLanes[lane] = null;
      } else {
        activeLanes[lane] = firstParent;
      }
    } else {
      activeLanes[lane] = null;
    }

    for (let pIdx = 1; pIdx < commit.parents.length; pIdx++) {
      const parentSha = commit.parents[pIdx];
      if (!parentSha || !shaToRow.has(parentSha)) continue;
      const alreadyTracked = activeLanes.includes(parentSha);
      if (!alreadyTracked) {
        const branchLane = allocLane();
        activeLanes[branchLane] = parentSha;
      }
    }

    const activeCount = activeLanes.filter((s) => s !== null).length;
    if (activeCount > maxLanes) maxLanes = activeCount;
    if (lane + 1 > maxLanes) maxLanes = lane + 1;
  }

  for (let row = 0; row < commits.length; row++) {
    const commit = commits[row];
    if (!commit) continue;
    const fromLane = shaToLane.get(commit.sha) ?? 0;

    commit.parents.forEach((parentSha, pIdx) => {
      const toRow = shaToRow.get(parentSha);
      if (toRow === undefined) return;
      const toLane = shaToLane.get(parentSha) ?? fromLane;
      edges.push({
        fromSha: commit.sha,
        toSha: parentSha,
        fromRow: row,
        toRow,
        fromLane,
        toLane,
        colorIndex: (pIdx === 0 ? fromLane : toLane) % 8,
        isMergeEdge: pIdx > 0,
      });
    });
  }

  return {
    totalCommits: commits.length,
    maxLanes: Math.max(1, maxLanes),
    lanes,
    edges,
  };
}
