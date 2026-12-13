import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Flame,
  Folder,
  FolderOpen,
  FolderTree,
  GitMerge,
  Route,
  Search,
  Users,
} from 'lucide-react';
import type {
  AuthorCanonical,
  CoChangeReport,
  FileHotspot,
  HotspotReport,
  LearningPath,
  LearningPathStep,
} from '@git-explorer/shared';
import { api } from '../lib/api';
import { formatCompactNumber, formatRelativeTime, getInitials } from '../lib/format';
import { EASE_OUT_EXPO } from '../lib/motion';
import { Loader } from '../components/Shell';

interface InsightsProps {
  repoId: string;
  onAskAboutFile: (path: string) => void;
}

export function Insights({ repoId, onAskAboutFile }: InsightsProps) {
  const [hotspots, setHotspots] = useState<HotspotReport | null>(null);
  const [coChanges, setCoChanges] = useState<CoChangeReport | null>(null);
  const [learningPath, setLearningPath] = useState<LearningPath | null>(null);
  const [authors, setAuthors] = useState<AuthorCanonical[]>([]);
  const [loading, setLoading] = useState(true);
  const [treeQuery, setTreeQuery] = useState('');
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.getHotspots(repoId).catch(() => null),
      api.getCoChanges(repoId).catch(() => null),
      api.getLearningPath(repoId).catch(() => null),
      api.getAuthors(repoId).catch(() => ({ repoId, authors: [] })),
    ])
      .then(([h, c, l, a]) => {
        if (cancelled) return;
        setHotspots(h);
        setCoChanges(c);
        setLearningPath(l);
        setAuthors(a.authors);

        // Pre-expand top-level directories so the repository tree is immediately scannable
        const initialExpanded = new Set<string>();
        const headFiles = (h?.files ?? []).filter((f) => f.existsAtHead);
        const sourceFiles = headFiles.length > 0 ? headFiles : (h?.files ?? []);
        for (const f of sourceFiles) {
          const firstSlash = f.path.indexOf('/');
          if (firstSlash > 0) {
            initialExpanded.add(f.path.slice(0, firstSlash));
          }
        }
        setExpandedDirs(initialExpanded);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId]);

  const allRepoFiles = useMemo(() => {
    const files = hotspots?.files ?? [];
    const headOnly = files.filter((f) => f.existsAtHead);
    return headOnly.length > 0 ? headOnly : files;
  }, [hotspots]);

  const filteredRepoFiles = useMemo(() => {
    const q = treeQuery.trim().toLowerCase();
    if (!q) return allRepoFiles;
    return allRepoFiles.filter((f) => f.path.toLowerCase().includes(q));
  }, [allRepoFiles, treeQuery]);

  const fileTree = useMemo(() => buildRepoFileTree(filteredRepoFiles), [filteredRepoFiles]);

  const allDirPaths = useMemo(() => {
    const dirs: string[] = [];
    const collect = (nodes: RepoTreeNode[]) => {
      for (const node of nodes) {
        if (node.kind === 'dir') {
          dirs.push(node.path);
          collect(node.children);
        }
      }
    };
    collect(fileTree);
    return dirs;
  }, [fileTree]);

  if (loading) {
    return <Loader compact label="Computing repository insights…" />;
  }

  const allHotspots = hotspots?.files ?? [];
  const topHotspots = allHotspots.slice(0, 12);
  const topPairs = coChanges?.pairs.slice(0, 9) ?? [];

  const totalAdditions = allHotspots.reduce((sum, f) => sum + f.additions, 0);
  const totalDeletions = allHotspots.reduce((sum, f) => sum + f.deletions, 0);
  const totalChangedLines = totalAdditions + totalDeletions;
  const totalAddPct = totalChangedLines > 0 ? (totalAdditions / totalChangedLines) * 100 : 0;
  const totalDelPct = totalChangedLines > 0 ? (totalDeletions / totalChangedLines) * 100 : 0;

  const steps = learningPath?.steps ?? [];
  const stage1 = steps.filter((s) => s.category === 'entry-point' || s.category === 'config');
  const stage2 = steps.filter((s) => s.category === 'core-hub');
  const stage3 = steps.filter((s) => s.category === 'high-churn' || s.category === 'recent-focus');

  // Ensure balanced 3-column onboarding even if categories skew
  const col1 = stage1.length > 0 ? stage1 : steps.slice(0, 3);
  const col2 = stage2.length > 0 ? stage2 : steps.slice(3, 6);
  const col3 = stage3.length > 0 ? stage3 : steps.slice(6, 9);

  return (
    <div className="mx-auto max-w-[1280px] space-y-10 px-4 py-8 md:px-6">
      {/* Overview summary tiles */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 shadow-xs backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
              Hot Files
            </span>
            <Flame className="h-4 w-4 text-[var(--warn)]" />
          </div>
          <div className="mt-2 font-mono text-[24px] font-semibold leading-none text-[var(--ink)] tabular-nums">
            {allHotspots.length}
          </div>
          <div className="mt-2 truncate font-mono text-[11px] text-[var(--ink-3)]">
            {topHotspots[0] ? `Top: ${topHotspots[0].path}` : 'No hotspot files'}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 shadow-xs backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
              Line Churn
            </span>
            <span className="font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
              {formatCompactNumber(totalChangedLines)}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2.5 font-mono text-[18px] font-semibold leading-none tabular-nums">
            <span className="text-[#22c55e]">+{formatCompactNumber(totalAdditions)}</span>
            <span className="text-[#ef4444]">-{formatCompactNumber(totalDeletions)}</span>
          </div>
          <div className="mt-3 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            <motion.div
              className="h-full bg-[#22c55e]"
              initial={{ width: '0%' }}
              animate={{ width: `${totalAddPct}%` }}
              transition={{ duration: 0.75, ease: EASE_OUT_EXPO }}
            />
            <motion.div
              className="h-full bg-[#ef4444]"
              initial={{ width: '0%' }}
              animate={{ width: `${totalDelPct}%` }}
              transition={{ duration: 0.75, delay: 0.05, ease: EASE_OUT_EXPO }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 shadow-xs backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
              Co-change Pairs
            </span>
            <GitMerge className="h-4 w-4 text-[var(--brand)]" />
          </div>
          <div className="mt-2 font-mono text-[24px] font-semibold leading-none text-[var(--ink)] tabular-nums">
            {coChanges?.pairs.length ?? 0}
          </div>
          <div className="mt-2 font-mono text-[11px] text-[var(--ink-3)]">
            Files frequently committed together
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 shadow-xs backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
              Contributors
            </span>
            <Users className="h-4 w-4 text-[var(--ok)]" />
          </div>
          <div className="mt-2 font-mono text-[24px] font-semibold leading-none text-[var(--ink)] tabular-nums">
            {authors.length}
          </div>
          <div className="mt-2 font-mono text-[11px] text-[var(--ink-3)]">
            {allRepoFiles.length} tracked files at HEAD
          </div>
        </div>
      </section>

      {/* 01 Where change concentrates */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--brand)]">
              01 Where change concentrates
            </div>
            <h2 className="mt-1 text-[20px] font-semibold text-[var(--ink)]">
              Hotspot churn &amp; revision frequency
            </h2>
          </div>
          <Flame className="h-5 w-5 text-[var(--warn)]" />
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 shadow-xs backdrop-blur-md">
          {topHotspots.length === 0 ? (
            <p className="text-[13px] text-[var(--ink-3)]">No hotspot data available.</p>
          ) : (
            <div className="space-y-2.5">
              {topHotspots.map((file, idx) => {
                const totalLines = file.additions + file.deletions;
                const addPct = totalLines > 0 ? (file.additions / totalLines) * 100 : 0;
                const delPct = totalLines > 0 ? (file.deletions / totalLines) * 100 : 0;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => onAskAboutFile(file.path)}
                    className="row-pill block w-full px-3 py-2 text-left"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate font-mono text-[12px] font-medium text-[var(--ink)]">
                        {file.path}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--ink-2)] tabular-nums">
                        {file.commitCount} commits ·{' '}
                        <span className="text-[#22c55e]">+{formatCompactNumber(file.additions)}</span>{' '}
                        <span className="text-[#ef4444]">-{formatCompactNumber(file.deletions)}</span>{' '}
                        · {file.distinctAuthors} authors
                      </span>
                    </div>
                    <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <motion.div
                        className="h-full bg-[#22c55e]"
                        initial={{ width: '0%' }}
                        animate={{ width: `${addPct}%` }}
                        transition={{
                          duration: 0.7,
                          delay: 0.04 + idx * 0.025,
                          ease: EASE_OUT_EXPO,
                        }}
                      />
                      <motion.div
                        className="h-full bg-[#ef4444]"
                        initial={{ width: '0%' }}
                        animate={{ width: `${delPct}%` }}
                        transition={{
                          duration: 0.7,
                          delay: 0.06 + idx * 0.025,
                          ease: EASE_OUT_EXPO,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 02 What moves together */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--brand)]">
              02 What moves together
            </div>
            <h2 className="mt-1 text-[20px] font-semibold text-[var(--ink)]">
              Co-change pairs across commits
            </h2>
          </div>
          <GitMerge className="h-5 w-5 text-[var(--brand)]" />
        </div>

        {topPairs.length === 0 ? (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 text-[13px] text-[var(--ink-3)] backdrop-blur-md">
            No strong co-change pairs detected.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {topPairs.map((pair) => (
              <div
                key={`${pair.fileA}-${pair.fileB}`}
                className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 shadow-xs backdrop-blur-md"
              >
                <div className="flex items-center justify-between font-mono text-[11px] text-[var(--ink-3)]">
                  <span>{pair.coChangeCount} shared commits</span>
                  <span className="rounded-full bg-[var(--brand)]/15 px-2 py-0.5 text-[var(--brand)]">
                    {Math.round(pair.confidence * 100)}% conf
                  </span>
                </div>
                <div className="mt-2.5 space-y-1 font-mono text-[11.5px]">
                  <div className="truncate text-[var(--ink)]" title={pair.fileA}>
                    {pair.fileA}
                  </div>
                  <div className="truncate text-[var(--ink-2)]" title={pair.fileB}>
                    ↔ {pair.fileB}
                  </div>
                </div>
                <div className="mt-3 text-[11px] text-[var(--ink-3)]">
                  Last together {formatRelativeTime(pair.lastCoChangedAt)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 03 A route in, from the outside */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--brand)]">
              03 A route in, from the outside
            </div>
            <h2 className="mt-1 text-[20px] font-semibold text-[var(--ink)]">
              Recommended onboarding stages
            </h2>
          </div>
          <Route className="h-5 w-5 text-[var(--ok)]" />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <OnboardingColumn
            title="Start here"
            subtitle="Entry points & configuration"
            accent="var(--brand)"
            steps={col1}
            onSelect={onAskAboutFile}
          />
          <OnboardingColumn
            title="Follow the imports"
            subtitle="Core architectural hubs"
            accent="var(--warn)"
            steps={col2}
            onSelect={onAskAboutFile}
          />
          <OnboardingColumn
            title="Go deeper"
            subtitle="High-churn & active internals"
            accent="var(--ok)"
            steps={col3}
            onSelect={onAskAboutFile}
          />
        </div>
      </section>

      {/* Contributors */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
              Contributors
            </div>
            <h2 className="mt-1 text-[18px] font-semibold text-[var(--ink)]">
              Active maintainers &amp; authors
            </h2>
          </div>
          <Users className="h-5 w-5 text-[var(--ink-3)]" />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {authors.slice(0, 12).map((author) => (
            <div
              key={author.id}
              className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-3 backdrop-blur-md"
            >
              {author.avatar.source !== 'initials' && author.avatar.url ? (
                <img
                  src={author.avatar.url}
                  alt={author.name}
                  className="h-9 w-9 shrink-0 rounded-full border border-[var(--line)] object-cover"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface-2)] font-mono text-[12px] font-semibold text-[var(--brand)]">
                  {getInitials(author.name)}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-[var(--ink)]">
                  {author.name}
                </div>
                <div className="font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
                  {author.commitCount} commits ·{' '}
                  <span className="text-[#22c55e]">+{formatCompactNumber(author.additions)}</span>{' '}
                  <span className="text-[#ef4444]">-{formatCompactNumber(author.deletions)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 04 Full Repository File Structure */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--brand)]">
              04 Repository structure
            </div>
            <h2 className="mt-1 text-[20px] font-semibold text-[var(--ink)]">
              Full repository file tree
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-[var(--line)] bg-[var(--surface)]/80 px-2.5 py-1 font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
              {allRepoFiles.length} files
            </span>
            <FolderTree className="h-5 w-5 text-[var(--brand)]" />
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 shadow-xs backdrop-blur-md">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
              <input
                type="text"
                value={treeQuery}
                onChange={(e) => setTreeQuery(e.target.value)}
                placeholder="Filter repository files…"
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/70 py-1.5 pl-8 pr-3 font-mono text-[12px] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--brand)] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setExpandedDirs(new Set(allDirPaths))}
                className="press rounded-lg border border-[var(--line)] bg-[var(--surface-2)]/70 px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={() => setExpandedDirs(new Set())}
                className="press rounded-lg border border-[var(--line)] bg-[var(--surface-2)]/70 px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                Collapse all
              </button>
            </div>
          </div>

          {fileTree.length === 0 ? (
            <p className="py-4 text-[13px] text-[var(--ink-3)]">
              {treeQuery ? 'No files match that filter.' : 'No repository files available.'}
            </p>
          ) : (
            <div className="max-h-[480px] space-y-0.5 overflow-y-auto pr-1">
              {fileTree.map((node) => (
                <RepoTreeItem
                  key={node.path}
                  node={node}
                  depth={0}
                  expandedDirs={expandedDirs}
                  forceExpand={treeQuery.trim().length > 0}
                  onToggleDir={(dirPath) => {
                    setExpandedDirs((prev) => {
                      const next = new Set(prev);
                      if (next.has(dirPath)) next.delete(dirPath);
                      else next.add(dirPath);
                      return next;
                    });
                  }}
                  onSelectFile={onAskAboutFile}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function OnboardingColumn({
  title,
  subtitle,
  accent,
  steps,
  onSelect,
}: {
  title: string;
  subtitle: string;
  accent: string;
  steps: LearningPathStep[];
  onSelect: (path: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 shadow-xs backdrop-blur-md">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
        <h3 className="text-[14px] font-semibold text-[var(--ink)]">{title}</h3>
      </div>
      <p className="mt-0.5 text-[12px] text-[var(--ink-3)]">{subtitle}</p>

      <div className="mt-3.5 space-y-2">
        {steps.length === 0 ? (
          <p className="text-[12px] text-[var(--ink-3)]">No files categorized in this stage.</p>
        ) : (
          steps.map((step) => (
            <button
              key={step.path}
              type="button"
              onClick={() => onSelect(step.path)}
              className="row-pill block w-full border border-[var(--line)]/60 bg-[var(--surface-2)]/45 p-2.5 text-left"
            >
              <div className="truncate font-mono text-[11.5px] font-medium text-[var(--brand)]">
                {step.path}
              </div>
              <div className="mt-1 text-[12px] leading-[17px] text-[var(--ink-2)]">
                {step.reason}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

type RepoTreeNode =
  | {
      kind: 'dir';
      name: string;
      path: string;
      fileCount: number;
      children: RepoTreeNode[];
    }
  | {
      kind: 'file';
      name: string;
      path: string;
      file: FileHotspot;
    };

function buildRepoFileTree(files: FileHotspot[]): RepoTreeNode[] {
  interface MutableDir {
    name: string;
    path: string;
    dirs: Map<string, MutableDir>;
    files: Array<{ name: string; path: string; file: FileHotspot }>;
  }

  const root: MutableDir = { name: '', path: '', dirs: new Map(), files: [] };

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    if (parts.length === 0) continue;

    let cursor = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i]!;
      const nextPath = cursor.path ? `${cursor.path}/${seg}` : seg;
      let child = cursor.dirs.get(seg);
      if (!child) {
        child = { name: seg, path: nextPath, dirs: new Map(), files: [] };
        cursor.dirs.set(seg, child);
      }
      cursor = child;
    }

    cursor.files.push({
      name: parts[parts.length - 1]!,
      path: file.path,
      file,
    });
  }

  const finalize = (dir: MutableDir): { nodes: RepoTreeNode[]; count: number } => {
    const dirNodes: RepoTreeNode[] = [];
    let count = 0;

    const sortedDirs = [...dir.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
    for (const d of sortedDirs) {
      const sub = finalize(d);
      count += sub.count;
      dirNodes.push({
        kind: 'dir',
        name: d.name,
        path: d.path,
        fileCount: sub.count,
        children: sub.nodes,
      });
    }

    const sortedFiles = [...dir.files].sort((a, b) => a.name.localeCompare(b.name));
    for (const f of sortedFiles) {
      count += 1;
      dirNodes.push({
        kind: 'file',
        name: f.name,
        path: f.path,
        file: f.file,
      });
    }

    return { nodes: dirNodes, count };
  };

  return finalize(root).nodes;
}

function RepoTreeItem({
  node,
  depth,
  expandedDirs,
  forceExpand,
  onToggleDir,
  onSelectFile,
}: {
  node: RepoTreeNode;
  depth: number;
  expandedDirs: Set<string>;
  forceExpand: boolean;
  onToggleDir: (path: string) => void;
  onSelectFile: (path: string) => void;
}) {
  if (node.kind === 'dir') {
    const isOpen = forceExpand || expandedDirs.has(node.path);
    return (
      <div>
        <button
          type="button"
          onClick={() => onToggleDir(node.path)}
          style={{ paddingLeft: `${8 + depth * 16}px` }}
          className="row-pill flex w-full items-center justify-between gap-2 py-1 pr-2 text-left"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
            )}
            {isOpen ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
            )}
            <span className="truncate font-mono text-[12px] font-medium text-[var(--ink)]">
              {node.name}
            </span>
          </span>
          <span className="shrink-0 font-mono text-[10.5px] text-[var(--ink-3)] tabular-nums">
            {node.fileCount}
          </span>
        </button>
        {isOpen && (
          <div>
            {node.children.map((child) => (
              <RepoTreeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                expandedDirs={expandedDirs}
                forceExpand={forceExpand}
                onToggleDir={onToggleDir}
                onSelectFile={onSelectFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelectFile(node.path)}
      style={{ paddingLeft: `${26 + depth * 16}px` }}
      className="row-pill flex w-full items-center justify-between gap-3 py-1 pr-2 text-left"
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
        <span className="truncate font-mono text-[12px] text-[var(--ink-2)]">{node.name}</span>
      </span>
      <span className="shrink-0 font-mono text-[10.5px] text-[var(--ink-3)] tabular-nums">
        {node.file.commitCount}c ·{' '}
        <span className="text-[#22c55e]">+{formatCompactNumber(node.file.additions)}</span>{' '}
        <span className="text-[#ef4444]">-{formatCompactNumber(node.file.deletions)}</span>
      </span>
    </button>
  );
}
