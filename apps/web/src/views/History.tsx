import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  FolderSearch,
  GitBranch,
  GitCommitHorizontal,
  Sparkles,
  User,
} from 'lucide-react';
import type {
  AuthorCanonical,
  CommitGraphLayout,
  CommitNode,
  RepoSummary,
} from '@git-explorer/shared';
import { api } from '../lib/api';
import { formatRelativeTime } from '../lib/format';
import { CommitGraphSvg, ROW_HEIGHT, deriveEdges } from '../components/CommitGraph';
import { Inspector } from '../components/Inspector';
import { Loader } from '../components/Shell';
import { EASE_OUT_EXPO } from '../lib/motion';

type TimeWindow = 'all' | '30d' | '7d';

interface HistoryProps {
  repoId: string;
  summary: RepoSummary;
  selectedSha: string | null;
  onSelectSha: (sha: string | null) => void;
  onOpenRangeSummary: () => void;
  onAskAboutCommit: (sha: string, subject: string) => void;
}

interface DropdownOption {
  value: string;
  label: string;
}

function GlassDropdown({
  label,
  value,
  options,
  icon,
  mono = false,
  onChange,
}: {
  label: string;
  value: string;
  options: DropdownOption[];
  icon: React.ReactNode;
  mono?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const active = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="press inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-2)]/75 px-3 py-1.5 text-[12px] text-[var(--ink)] backdrop-blur-md transition-colors hover:border-[var(--line-2)]"
      >
        {icon}
        <span className={`max-w-[140px] truncate ${mono ? 'font-mono text-[11.5px]' : ''}`}>
          {active?.label ?? value}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[var(--ink-3)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="listbox"
            aria-label={label}
            data-lenis-prevent
            className="material-thick absolute left-0 z-50 mt-1.5 max-h-64 min-w-[210px] max-w-[280px] overflow-y-auto rounded-2xl border border-[var(--line-2)] p-1.5 shadow-[var(--shadow-pop)] backdrop-blur-md"
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                    selected
                      ? 'bg-[var(--brand)]/15 text-[var(--brand)] font-medium'
                      : 'text-[var(--ink-2)] hover:bg-[var(--hover)] hover:text-[var(--ink)]'
                  } ${mono ? 'font-mono text-[11.5px]' : ''}`}
                >
                  <span className="truncate">{opt.label}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function History({
  repoId,
  summary,
  selectedSha,
  onSelectSha,
  onOpenRangeSummary,
  onAskAboutCommit,
}: HistoryProps) {
  const [commits, setCommits] = useState<CommitNode[]>([]);
  const [graphLayout, setGraphLayout] = useState<CommitGraphLayout | null>(null);
  const [authors, setAuthors] = useState<AuthorCanonical[]>([]);
  const [loading, setLoading] = useState(true);

  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [pathFilter, setPathFilter] = useState<string>('');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('all');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.getCommits(repoId, { limit: 400 }),
      api.getGraph(repoId).catch(() => null),
      api.getAuthors(repoId).catch(() => ({ repoId, authors: [] })),
    ])
      .then(([commitsRes, graphRes, authorsRes]) => {
        if (cancelled) return;
        setCommits(commitsRes.commits);
        setGraphLayout(graphRes);
        setAuthors(authorsRes.authors);
        if (!selectedSha && commitsRes.commits[0]) {
          onSelectSha(commitsRes.commits[0].sha);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId]);

  const filteredCommits = useMemo(() => {
    const now = Date.now();
    const windowMs =
      timeWindow === '7d'
        ? 7 * 86400_000
        : timeWindow === '30d'
          ? 30 * 86400_000
          : null;
    const pathLower = pathFilter.trim().toLowerCase();

    return commits.filter((c) => {
      if (branchFilter !== 'all') {
        const matchesRef = c.refs.some((r) => r.includes(branchFilter));
        // If branch is defaultBranch, allow commits without explicit ref tags
        if (branchFilter !== summary.defaultBranch && !matchesRef) return false;
      }
      if (authorFilter !== 'all' && c.authorId !== authorFilter) {
        return false;
      }
      if (windowMs !== null) {
        const t = new Date(c.authoredAt).getTime();
        if (!Number.isNaN(t) && now - t > windowMs) return false;
      }
      if (pathLower) {
        const hit =
          c.subject.toLowerCase().includes(pathLower) ||
          c.shortSha.toLowerCase().startsWith(pathLower) ||
          c.files.some((f) => f.path.toLowerCase().includes(pathLower));
        if (!hit) return false;
      }
      return true;
    });
  }, [commits, branchFilter, authorFilter, pathFilter, timeWindow, summary.defaultBranch]);

  const { laneBySha, edges, maxLane } = useMemo(
    () => deriveEdges(filteredCommits, graphLayout),
    [filteredCommits, graphLayout],
  );

  // j / k keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'j' || e.key === 'k') {
        if (filteredCommits.length === 0) return;
        e.preventDefault();
        const curIdx = filteredCommits.findIndex((c) => c.sha === selectedSha);
        const nextIdx =
          e.key === 'j'
            ? Math.min(filteredCommits.length - 1, curIdx < 0 ? 0 : curIdx + 1)
            : Math.max(0, curIdx < 0 ? 0 : curIdx - 1);
        const nextCommit = filteredCommits[nextIdx];
        if (nextCommit) onSelectSha(nextCommit.sha);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredCommits, selectedSha, onSelectSha]);

  return (
    <div className="flex h-[calc(100vh-56px)] min-h-[540px] flex-col lg:flex-row">
      {/* Left: Filter bar + Graph & Commit list */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Branch */}
            <GlassDropdown
              label="Filter by branch"
              value={branchFilter}
              mono
              icon={<GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />}
              options={[
                { value: 'all', label: 'All branches' },
                ...summary.branches.slice(0, 20).map((b) => ({
                  value: b.name,
                  label: b.name,
                })),
              ]}
              onChange={setBranchFilter}
            />

            {/* Author */}
            <GlassDropdown
              label="Filter by author"
              value={authorFilter}
              icon={<User className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />}
              options={[
                { value: 'all', label: 'All authors' },
                ...authors.map((a) => ({
                  value: a.id,
                  label: `${a.name} (${a.commitCount})`,
                })),
              ]}
              onChange={setAuthorFilter}
            />

            {/* Path / message */}
            <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-2)]/75 px-3 py-1.5 text-[12px] backdrop-blur-md">
              <FolderSearch className="h-3.5 w-3.5 text-[var(--ink-3)]" />
              <input
                type="text"
                value={pathFilter}
                onChange={(e) => setPathFilter(e.target.value)}
                placeholder="Filter path or SHA…"
                className="w-36 bg-transparent font-mono text-[11.5px] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none sm:w-44"
              />
            </label>

            {/* Time window */}
            <div className="inline-flex rounded-full border border-[var(--line)] bg-[var(--surface-2)]/75 p-0.5 text-[11.5px] backdrop-blur-md">
              {(['all', '30d', '7d'] as TimeWindow[]).map((win) => (
                <button
                  key={win}
                  type="button"
                  onClick={() => setTimeWindow(win)}
                  className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                    timeWindow === win
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  {win === 'all' ? 'All time' : win}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden font-mono text-[11px] text-[var(--ink-3)] xl:inline">
              {filteredCommits.length} commits · j / k
            </span>
            <button
              type="button"
              onClick={onOpenRangeSummary}
              className="press inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-2)]/80 px-3 py-1 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--line-2)]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--brand)]" />
              Summarize range
            </button>
          </div>
        </div>

        {/* Commit graph + rows */}
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          <AnimatePresence mode="wait">
            {loading ? (
              <motion.div
                key="history-loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              >
                <Loader compact label="Loading commit history…" />
              </motion.div>
            ) : filteredCommits.length === 0 ? (
              <motion.div
                key="history-empty"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="flex h-64 flex-col items-center justify-center text-center"
              >
                <GitCommitHorizontal className="h-7 w-7 text-[var(--ink-3)]" />
                <p className="mt-2 text-[13px] font-medium text-[var(--ink-2)]">
                  No commits match the active filters
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="history-list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                className="flex items-start"
              >
                <CommitGraphSvg
                  commits={filteredCommits}
                  laneBySha={laneBySha}
                  edges={edges}
                  maxLane={maxLane}
                  selectedSha={selectedSha}
                />

                <div className="min-w-0 flex-1">
                  {filteredCommits.map((commit) => {
                    const isSelected = commit.sha === selectedSha;
                    return (
                      <button
                        key={commit.sha}
                        type="button"
                        onClick={() => onSelectSha(commit.sha)}
                        style={{ height: `${ROW_HEIGHT}px` }}
                        className={`row-pill flex w-full items-center justify-between gap-4 px-3 text-left ${
                          isSelected
                            ? 'bg-[var(--surface-2)] ring-1 ring-[var(--line-2)]'
                            : ''
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
                          <span className="shrink-0 font-mono text-[11.5px] text-[var(--brand)]">
                            {commit.shortSha}
                          </span>
                          <span className="min-w-0 truncate text-[13px] font-medium text-[var(--ink)]">
                            {commit.subject}
                          </span>
                          {commit.refs.slice(0, 2).map((r) => (
                            <span
                              key={r}
                              title={r}
                              className="hidden max-w-[128px] shrink-0 truncate rounded-full border border-[var(--line)] bg-[var(--surface-2)]/80 px-2 py-0.5 font-mono text-[10px] text-[var(--brand)] sm:inline-block"
                            >
                              {r}
                            </span>
                          ))}
                        </div>

                        <div className="flex shrink-0 items-center gap-3.5 font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
                          <span className="hidden max-w-[120px] shrink-0 truncate font-sans text-[12px] text-[var(--ink-2)] md:inline-block">
                            {commit.authorName}
                          </span>
                          <span className="hidden shrink-0 whitespace-nowrap sm:inline-block">
                            <span className="text-[var(--ok)]">+{commit.additions}</span>{' '}
                            <span className="text-[var(--err)]">-{commit.deletions}</span>
                          </span>
                          <span className="min-w-[54px] shrink-0 whitespace-nowrap text-right">
                            {formatRelativeTime(commit.authoredAt)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Right: 470px Inspector */}
      <Inspector
        repoId={repoId}
        sha={selectedSha}
        onClose={() => onSelectSha(null)}
        onSelectCommit={(sha) => onSelectSha(sha)}
        onAskAboutCommit={onAskAboutCommit}
      />
    </div>
  );
}
