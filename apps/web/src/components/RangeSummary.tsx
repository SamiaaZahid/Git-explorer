import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, GitCompare, Sparkles, X } from 'lucide-react';
import type { RangeSummaryResponse, RepoSummary } from '@git-explorer/shared';
import { api } from '../lib/api';
import { formatCompactNumber } from '../lib/format';
import { SPRING_SNAPPY, useStream } from '../lib/motion';

interface RangeSummaryProps {
  repoId: string;
  summary: RepoSummary;
  open: boolean;
  onClose: () => void;
  onSelectCommit: (sha: string) => void;
}

export function RangeSummary({
  repoId,
  summary,
  open,
  onClose,
  onSelectCommit,
}: RangeSummaryProps) {
  const safeOffset = Math.max(1, Math.min(5, summary.totalCommits - 1));
  const defaultFrom =
    summary.tags[0]?.name ??
    (summary.totalCommits > 1 ? `HEAD~${safeOffset}` : 'HEAD');
  const [fromRef, setFromRef] = useState(defaultFrom);
  const [toRef, setToRef] = useState(summary.defaultBranch || 'HEAD');
  const [result, setResult] = useState<RangeSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { shown: streamedNarrative, done: narrativeDone } = useStream(
    result?.narrative ?? '',
    Boolean(result?.narrative),
    1,
    40,
  );

  useEffect(() => {
    if (!open) {
      setError(null);
    } else if (!result) {
      setFromRef(defaultFrom);
      setToRef(summary.defaultBranch || 'HEAD');
    }
  }, [open, defaultFrom, summary.defaultBranch, result]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromRef.trim() || !toRef.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.summarizeRange(repoId, {
        fromRef: fromRef.trim(),
        toRef: toRef.trim(),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to summarize range');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={SPRING_SNAPPY}
            onClick={(e) => e.stopPropagation()}
            className="gborder material-thick flex max-h-[85vh] w-full max-w-[700px] flex-col overflow-hidden rounded-2xl shadow-[var(--shadow-pop)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-[var(--brand)]" />
                <h2 className="text-[14px] font-semibold text-[var(--ink)]">
                  Summarize ref range
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close range summary"
                className="rounded-md p-1 text-[var(--ink-3)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleRun}
              className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] bg-[var(--surface-2)]/50 px-5 py-3"
            >
              <input
                type="text"
                value={fromRef}
                onChange={(e) => setFromRef(e.target.value)}
                placeholder="From ref / tag / SHA"
                className="min-w-[140px] flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 font-mono text-[12px] text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
              />
              <ArrowRight className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
              <input
                type="text"
                value={toRef}
                onChange={(e) => setToRef(e.target.value)}
                placeholder="To ref / HEAD"
                className="min-w-[140px] flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 font-mono text-[12px] text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="press inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand)] px-4 py-1.5 text-[12.5px] font-semibold text-[var(--brand-ink)] hover:brightness-105 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {loading ? 'Summarizing…' : 'Summarize'}
              </button>
            </form>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {error && (
                <div className="rounded-lg border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-[12.5px] text-[var(--err)]">
                  {error}
                </div>
              )}

              {result ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <StatBox label="Commits" value={String(result.stats.commitCount)} />
                    <StatBox label="Files touched" value={String(result.stats.filesTouched)} />
                    <StatBox label="Authors" value={String(result.stats.distinctAuthors)} />
                    <StatBox
                      label="Churn"
                      value={`+${formatCompactNumber(result.stats.additions)} / -${formatCompactNumber(result.stats.deletions)}`}
                    />
                  </div>

                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 p-4">
                    <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
                      {result.usedLlm ? 'AI Range Narrative' : 'Deterministic Range Summary'}
                    </div>
                    <p className="whitespace-pre-wrap text-[13px] leading-[20px] text-[var(--ink)]">
                      {streamedNarrative}
                      {!narrativeDone && <span className="caret" />}
                    </p>
                  </div>

                  {result.commits.length > 0 && (
                    <div>
                      <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
                        Commits in range ({result.commits.length})
                      </div>
                      <div className="space-y-1">
                        {result.commits.slice(0, 15).map((c) => (
                          <button
                            key={c.sha}
                            type="button"
                            onClick={() => {
                              onSelectCommit(c.sha);
                              onClose();
                            }}
                            className="row-pill flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="font-mono text-[11px] text-[var(--brand)]">
                                {c.shortSha}
                              </span>
                              <span className="truncate text-[12.5px] text-[var(--ink)]">
                                {c.subject}
                              </span>
                            </div>
                            <span className="shrink-0 text-[11.5px] text-[var(--ink-3)]">
                              {c.authorName}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                !loading && (
                  <p className="py-8 text-center text-[13px] text-[var(--ink-3)]">
                    Enter two Git refs (e.g. <code className="font-mono">HEAD~5</code> and{' '}
                    <code className="font-mono">HEAD</code>) to generate a release or branch
                    briefing.
                  </p>
                )
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)]/60 px-3 py-2">
      <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
        {label}
      </div>
      <div className="mt-0.5 font-mono text-[14px] font-semibold text-[var(--ink)] tabular-nums">
        {value}
      </div>
    </div>
  );
}
