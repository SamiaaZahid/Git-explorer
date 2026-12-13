import path from 'node:path';
import type {
  CoChangePair,
  CoChangeReport,
  CommitNode,
  DependencyGraph,
  DirectoryHotspot,
  FileHotspot,
  HotspotReport,
  LearningPath,
  LearningPathStep,
  MissingFileRecord,
  MissingFilesReport,
  RangeSummaryResponse,
} from '@git-explorer/shared';

export function computeHotspots(
  repoId: string,
  commits: CommitNode[],
  headFilesSet: Set<string>,
): HotspotReport {
  type Acc = {
    commitCount: number;
    additions: number;
    deletions: number;
    authors: Set<string>;
    lastModifiedAt: string;
  };

  const fileAcc = new Map<string, Acc>();
  const nowMs = Date.now();

  for (const commit of commits) {
    for (const file of commit.files) {
      let acc = fileAcc.get(file.path);
      if (!acc) {
        acc = {
          commitCount: 0,
          additions: 0,
          deletions: 0,
          authors: new Set(),
          lastModifiedAt: commit.authoredAt,
        };
        fileAcc.set(file.path, acc);
      }
      acc.commitCount += 1;
      acc.additions += file.additions;
      acc.deletions += file.deletions;
      acc.authors.add(commit.authorId);
      if (commit.authoredAt && commit.authoredAt > acc.lastModifiedAt) {
        acc.lastModifiedAt = commit.authoredAt;
      }
    }
  }

  const files: FileHotspot[] = [];
  const dirMap = new Map<
    string,
    { fileCount: Set<string>; commitCount: number; churn: number; scoreSum: number }
  >();

  for (const [filePath, acc] of fileAcc.entries()) {
    const churn = acc.additions + acc.deletions;
    const modMs = acc.lastModifiedAt ? Date.parse(acc.lastModifiedAt) : nowMs;
    const ageDays = Math.max(0, (nowMs - (Number.isNaN(modMs) ? nowMs : modMs)) / (1000 * 60 * 60 * 24));
    const recencyFactor = 1 / (1 + ageDays / 90);
    const score = Number(
      (
        acc.commitCount * 3 +
        Math.log1p(churn) * 2 +
        acc.authors.size * 1.5 +
        recencyFactor * 4
      ).toFixed(2),
    );

    files.push({
      path: filePath,
      commitCount: acc.commitCount,
      additions: acc.additions,
      deletions: acc.deletions,
      churn,
      distinctAuthors: acc.authors.size,
      lastModifiedAt: acc.lastModifiedAt,
      existsAtHead: headFilesSet.has(filePath),
      score,
    });

    const dir = path.posix.dirname(filePath);
    const dirName = dir === '.' ? '(root)' : dir;
    let dAcc = dirMap.get(dirName);
    if (!dAcc) {
      dAcc = { fileCount: new Set(), commitCount: 0, churn: 0, scoreSum: 0 };
      dirMap.set(dirName, dAcc);
    }
    dAcc.fileCount.add(filePath);
    dAcc.commitCount += acc.commitCount;
    dAcc.churn += churn;
    dAcc.scoreSum += score;
  }

  files.sort((a, b) => b.score - a.score);

  const directories: DirectoryHotspot[] = [...dirMap.entries()]
    .map(([directory, dAcc]) => ({
      directory,
      fileCount: dAcc.fileCount.size,
      commitCount: dAcc.commitCount,
      churn: dAcc.churn,
      score: Number(dAcc.scoreSum.toFixed(2)),
    }))
    .sort((a, b) => b.score - a.score);

  return {
    repoId,
    files,
    directories,
  };
}

export function computeCoChanges(repoId: string, commits: CommitNode[]): CoChangeReport {
  const fileCommitCounts = new Map<string, number>();
  const pairCounts = new Map<string, { count: number; lastCoChangedAt: string }>();

  for (const commit of commits) {
    const uniqueFiles = [...new Set(commit.files.map((f) => f.path))].sort();
    for (const f of uniqueFiles) {
      fileCommitCounts.set(f, (fileCommitCounts.get(f) ?? 0) + 1);
    }

    // Skip massive bulk commits (>60 files) to avoid O(N^2) noise
    if (uniqueFiles.length < 2 || uniqueFiles.length > 60) continue;

    for (let i = 0; i < uniqueFiles.length; i++) {
      const fileA = uniqueFiles[i]!;
      for (let j = i + 1; j < uniqueFiles.length; j++) {
        const fileB = uniqueFiles[j]!;
        const key = `${fileA}\0${fileB}`;
        const existing = pairCounts.get(key);
        if (!existing) {
          pairCounts.set(key, { count: 1, lastCoChangedAt: commit.authoredAt });
        } else {
          existing.count += 1;
          if (commit.authoredAt > existing.lastCoChangedAt) {
            existing.lastCoChangedAt = commit.authoredAt;
          }
        }
      }
    }
  }

  const minThreshold = commits.length >= 4 ? 2 : 1;
  const pairs: CoChangePair[] = [];

  for (const [key, data] of pairCounts.entries()) {
    if (data.count < minThreshold) continue;
    const [fileA, fileB] = key.split('\0');
    if (!fileA || !fileB) continue;
    const aCount = fileCommitCounts.get(fileA) ?? data.count;
    const bCount = fileCommitCounts.get(fileB) ?? data.count;
    const union = aCount + bCount - data.count;
    const jaccard = union > 0 ? Number((data.count / union).toFixed(3)) : 0;
    const minCommits = Math.min(aCount, bCount);
    const confidence = minCommits > 0 ? Number((data.count / minCommits).toFixed(3)) : 0;

    pairs.push({
      fileA,
      fileB,
      coChangeCount: data.count,
      fileACommits: aCount,
      fileBCommits: bCount,
      jaccard,
      confidence,
      lastCoChangedAt: data.lastCoChangedAt,
    });
  }

  pairs.sort((a, b) => {
    if (b.coChangeCount !== a.coChangeCount) return b.coChangeCount - a.coChangeCount;
    return b.jaccard - a.jaccard;
  });

  return {
    repoId,
    pairs: pairs.slice(0, 200),
  };
}

export function computeMissingFiles(
  repoId: string,
  commits: CommitNode[],
  headFilesSet: Set<string>,
): MissingFilesReport {
  // Commits are newest-first from git log (--topo-order --date-order).
  // Iterate chronologically (oldest -> newest) so deletion/rename timeline is exact.
  const chronological = [...commits].reverse();

  type Tracker = {
    historyShas: string[];
    lastSeenSha: string;
    lastSeenAt: string;
    removed?: {
      status: 'deleted' | 'renamed';
      renamedTo?: string;
      deletedInSha: string;
      deletedAt: string;
      deletedByAuthorId: string;
      deletedByName: string;
    };
  };

  const trackers = new Map<string, Tracker>();

  const ensureTracker = (p: string): Tracker => {
    let t = trackers.get(p);
    if (!t) {
      t = { historyShas: [], lastSeenSha: '', lastSeenAt: '' };
      trackers.set(p, t);
    }
    return t;
  };

  for (const commit of chronological) {
    for (const file of commit.files) {
      if (file.status === 'R' && file.previousPath) {
        const oldT = ensureTracker(file.previousPath);
        oldT.historyShas.push(commit.sha);
        if (!oldT.lastSeenSha) {
          oldT.lastSeenSha = commit.sha;
          oldT.lastSeenAt = commit.authoredAt;
        }
        oldT.removed = {
          status: 'renamed',
          renamedTo: file.path,
          deletedInSha: commit.sha,
          deletedAt: commit.authoredAt,
          deletedByAuthorId: commit.authorId,
          deletedByName: commit.authorName,
        };

        const newT = ensureTracker(file.path);
        newT.historyShas.push(commit.sha);
        newT.lastSeenSha = commit.sha;
        newT.lastSeenAt = commit.authoredAt;
        newT.removed = undefined;
      } else if (file.status === 'D') {
        const t = ensureTracker(file.path);
        t.historyShas.push(commit.sha);
        t.removed = {
          status: 'deleted',
          deletedInSha: commit.sha,
          deletedAt: commit.authoredAt,
          deletedByAuthorId: commit.authorId,
          deletedByName: commit.authorName,
        };
      } else {
        const t = ensureTracker(file.path);
        t.historyShas.push(commit.sha);
        t.lastSeenSha = commit.sha;
        t.lastSeenAt = commit.authoredAt;
        t.removed = undefined;
      }
    }
  }

  const missing: MissingFileRecord[] = [];
  for (const [filePath, t] of trackers.entries()) {
    if (headFilesSet.has(filePath)) continue;
    if (!t.removed) continue;

    missing.push({
      path: filePath,
      status: t.removed.status,
      renamedTo: t.removed.renamedTo,
      lastSeenSha: t.lastSeenSha || t.removed.deletedInSha,
      lastSeenAt: t.lastSeenAt || t.removed.deletedAt,
      deletedInSha: t.removed.deletedInSha,
      deletedAt: t.removed.deletedAt,
      deletedByAuthorId: t.removed.deletedByAuthorId,
      deletedByName: t.removed.deletedByName,
      totalCommitsBeforeRemoval: t.historyShas.length,
      historyShas: [...t.historyShas].reverse(),
    });
  }

  missing.sort((a, b) => (b.deletedAt > a.deletedAt ? 1 : -1));

  return {
    repoId,
    totalMissing: missing.length,
    files: missing,
  };
}

export function computeLearningPath(
  repoId: string,
  headFiles: string[],
  hotspots: HotspotReport,
  depGraph: DependencyGraph,
): LearningPath {
  const nodeMap = new Map(depGraph.nodes.map((n) => [n.path, n]));
  const hotspotMap = new Map(hotspots.files.map((h) => [h.path, h]));
  const picked = new Set<string>();
  const steps: LearningPathStep[] = [];

  const pushStep = (
    filePath: string,
    category: LearningPathStep['category'],
    title: string,
    reason: string,
  ) => {
    if (picked.has(filePath)) return;
    picked.add(filePath);
    const dep = nodeMap.get(filePath);
    const hot = hotspotMap.get(filePath);
    steps.push({
      order: steps.length + 1,
      path: filePath,
      category,
      title,
      reason,
      inDegree: dep?.inDegree ?? 0,
      outDegree: dep?.outDegree ?? 0,
      commitCount: hot?.commitCount ?? dep?.commitCount ?? 0,
      lastModifiedAt: hot?.lastModifiedAt,
    });
  };

  // 1. Project manifest / overview config files
  const configPriority = [
    'README.md',
    'package.json',
    'pyproject.toml',
    'pom.xml',
    'build.gradle',
    'tsconfig.json',
  ];
  for (const cfg of configPriority) {
    if (headFiles.includes(cfg)) {
      pushStep(
        cfg,
        'config',
        `Project Overview (${cfg})`,
        'Establishes project dependencies, scripts, and module configuration.',
      );
      if (steps.length >= 2) break;
    }
  }

  // 2. Entry points (files with high outDegree and low inDegree, or canonical names)
  const entryNameRe = /(^|\/)(index|main|app|server|cli)\.(ts|tsx|js|jsx|py|java)$/i;
  const entryCandidates = depGraph.nodes
    .filter((n) => entryNameRe.test(n.path) || (n.outDegree >= 2 && n.inDegree === 0))
    .sort((a, b) => b.outDegree - a.outDegree || a.inDegree - b.inDegree);

  for (const node of entryCandidates.slice(0, 3)) {
    pushStep(
      node.path,
      'entry-point',
      `Entry Point (${path.posix.basename(node.path)})`,
      `Orchestrates ${node.outDegree} downstream module imports with ${node.inDegree} incoming references.`,
    );
  }

  // 3. Core architectural hubs (highest inDegree)
  const coreHubs = [...depGraph.nodes]
    .filter((n) => n.inDegree > 0)
    .sort((a, b) => b.inDegree - a.inDegree);

  for (const node of coreHubs.slice(0, 4)) {
    pushStep(
      node.path,
      'core-hub',
      `Core Module (${path.posix.basename(node.path)})`,
      `Imported by ${node.inDegree} modules across the codebase.`,
    );
  }

  // 4. High-churn hotspots
  for (const hot of hotspots.files.filter((h) => h.existsAtHead).slice(0, 4)) {
    pushStep(
      hot.path,
      'high-churn',
      `Active Hotspot (${path.posix.basename(hot.path)})`,
      `Touched in ${hot.commitCount} commits (${hot.churn} lines churned by ${hot.distinctAuthors} author(s)).`,
    );
  }

  // 5. Recent focus (most recently modified tracked file not yet included)
  const recentFiles = [...hotspots.files]
    .filter((h) => h.existsAtHead)
    .sort((a, b) => (b.lastModifiedAt > a.lastModifiedAt ? 1 : -1));
  for (const rec of recentFiles.slice(0, 2)) {
    pushStep(
      rec.path,
      'recent-focus',
      `Recent Work (${path.posix.basename(rec.path)})`,
      `Most recently updated module (${rec.lastModifiedAt}).`,
    );
  }

  return {
    repoId,
    generatedAt: new Date().toISOString(),
    steps: steps.slice(0, 12),
  };
}

export function buildDeterministicRangeSummary(
  repoId: string,
  fromRef: string,
  toRef: string,
  resolvedFromSha: string | undefined,
  resolvedToSha: string | undefined,
  rangeCommits: CommitNode[],
): RangeSummaryResponse {
  let mergeCount = 0;
  let additions = 0;
  let deletions = 0;
  const touchedFiles = new Map<string, { commitCount: number; additions: number; deletions: number }>();
  const authors = new Map<
    string,
    { authorId: string; name: string; commitCount: number; additions: number; deletions: number }
  >();

  for (const commit of rangeCommits) {
    if (commit.isMerge) mergeCount += 1;
    additions += commit.additions;
    deletions += commit.deletions;

    let a = authors.get(commit.authorId);
    if (!a) {
      a = {
        authorId: commit.authorId,
        name: commit.authorName,
        commitCount: 0,
        additions: 0,
        deletions: 0,
      };
      authors.set(commit.authorId, a);
    }
    a.commitCount += 1;
    a.additions += commit.additions;
    a.deletions += commit.deletions;

    for (const f of commit.files) {
      let tf = touchedFiles.get(f.path);
      if (!tf) {
        tf = { commitCount: 0, additions: 0, deletions: 0 };
        touchedFiles.set(f.path, tf);
      }
      tf.commitCount += 1;
      tf.additions += f.additions;
      tf.deletions += f.deletions;
    }
  }

  const topAuthors = [...authors.values()].sort((a, b) => b.commitCount - a.commitCount);
  const topFiles = [...touchedFiles.entries()]
    .map(([filePath, info]) => ({ path: filePath, ...info }))
    .sort((a, b) => b.commitCount - a.commitCount || b.additions + b.deletions - (a.additions + a.deletions));

  const commitSummaries = rangeCommits.slice(0, 50).map((c) => ({
    sha: c.sha,
    shortSha: c.shortSha,
    subject: c.subject,
    authorName: c.authorName,
    authoredAt: c.authoredAt,
  }));

  const leadAuthor = topAuthors[0]?.name ?? 'N/A';
  const leadFile = topFiles[0]?.path ?? 'N/A';
  const narrative =
    rangeCommits.length === 0
      ? `No commits found in range ${fromRef}..${toRef}.`
      : `Range ${fromRef}..${toRef} includes ${rangeCommits.length} commit(s) (${mergeCount} merge(s)) by ${topAuthors.length} author(s), touching ${touchedFiles.size} file(s) with +${additions}/-${deletions} lines. Top contributor: ${leadAuthor}. Most active file: ${leadFile}.`;

  return {
    repoId,
    fromRef,
    toRef,
    resolvedFromSha,
    resolvedToSha,
    stats: {
      commitCount: rangeCommits.length,
      mergeCount,
      additions,
      deletions,
      filesTouched: touchedFiles.size,
      distinctAuthors: topAuthors.length,
    },
    topAuthors: topAuthors.slice(0, 10),
    topFiles: topFiles.slice(0, 15),
    commits: commitSummaries,
    narrative,
    usedLlm: false,
  };
}
