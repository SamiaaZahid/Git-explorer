import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Database,
  GitBranch,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { AnalysisProgress, LearningPath, RepoSummary } from '@git-explorer/shared';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../lib/motion';
import { formatCompactNumber, formatShortDate } from '../lib/format';
import { Logo } from './Logo';

interface IntakePanelProps {
  source: string;
  progress: AnalysisProgress | null;
  isAnalyzing: boolean;
  error: string | null;
  readySummary: RepoSummary | null;
  readyLearningPath: LearningPath | null;
  onOpenWorkspace: (repoId: string) => void;
  onRetry?: () => void;
}

type StepStatus = 'done' | 'active' | 'pending' | 'error';

function deriveSteps(
  progress: AnalysisProgress | null,
  isAnalyzing: boolean,
  error: string | null,
  readySummary: RepoSummary | null,
): Array<{ id: string; label: string; detail: string; status: StepStatus }> {
  const stage = progress?.stage;

  const isDone = Boolean(readySummary) || stage === 'ready';
  const hasErr = Boolean(error) || stage === 'error';

  const step1Done = Boolean(progress) || isDone;
  const step2Done =
    isDone ||
    stage === 'parsing-history' ||
    stage === 'computing-graph' ||
    stage === 'building-dependencies' ||
    stage === 'indexing-search';
  const step3Done = isDone;

  let s1: StepStatus = step1Done ? 'done' : isAnalyzing ? 'active' : 'pending';
  let s2: StepStatus = step2Done
    ? 'done'
    : stage === 'cloning' || stage === 'fetching' || stage === 'queued'
      ? 'active'
      : 'pending';
  let s3: StepStatus = step3Done
    ? 'done'
    : stage === 'parsing-history' ||
        stage === 'computing-graph' ||
        stage === 'building-dependencies' ||
        stage === 'indexing-search'
      ? 'active'
      : 'pending';

  if (hasErr) {
    if (!step1Done) s1 = 'error';
    else if (!step2Done) s2 = 'error';
    else s3 = 'error';
  }

  return [
    {
      id: 'validate',
      label: 'Validate URL',
      detail: step1Done ? 'Source normalized & verified' : 'Checking remote or local path',
      status: s1,
    },
    {
      id: 'clone',
      label: 'Clone repository',
      detail:
        stage === 'cloning' || stage === 'fetching'
          ? progress?.message || 'Cloning bare mirror…'
          : step2Done
            ? 'Git object store ready'
            : 'Waiting for clone',
      status: s2,
    },
    {
      id: 'facts',
      label: 'Read git facts',
      detail:
        s3 === 'active'
          ? `${progress?.message || 'Indexing commits & imports'}${
              progress?.processedCommits ? ` (${progress.processedCommits} commits)` : ''
            }`
          : step3Done
            ? 'Commit graph, imports & hotspots indexed'
            : 'Commit graph, imports & hotspots',
      status: s3,
    },
  ];
}

export function IntakePanel({
  source,
  progress,
  isAnalyzing,
  error,
  readySummary,
  readyLearningPath,
  onOpenWorkspace,
  onRetry,
}: IntakePanelProps) {
  if (!isAnalyzing && !progress && !error && !readySummary) {
    return null;
  }

  const steps = deriveSteps(progress, isAnalyzing, error, readySummary);
  const isCacheHit =
    Boolean(readySummary) &&
    (progress?.message?.toLowerCase().includes('cache') ||
      progress?.processedCommits === 0 ||
      Boolean(progress?.startedAt && progress?.completedAt && progress.startedAt === progress.completedAt));

  const startHere = readyLearningPath?.steps.slice(0, 3) ?? [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
      className="mx-auto mt-6 w-full max-w-[660px] text-left"
    >
      <div className="gborder rounded-xl bg-[#141413]/80 p-5 shadow-[0_24px_64px_rgba(0,0,0,0.5)] backdrop-blur-md">
        {/* Header row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-2 w-2 rounded-full bg-[#7fd0d9]" />
            <span className="truncate font-mono text-[12px] text-white/80">
              {readySummary?.source || progress?.source || source}
            </span>
          </div>
          {isCacheHit && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-[#7fd0d9] backdrop-blur-sm">
              <Database className="h-3 w-3" />
              Cache hit
            </span>
          )}
          {!isCacheHit && isAnalyzing && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-white/65">
              <Logo size={14} animated />
              Analyzing
            </span>
          )}
        </div>

        {/* Step list */}
        <div className="mt-4 space-y-2.5">
          {steps.map((step, idx) => (
            <motion.div
              key={step.id}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.05, duration: 0.25 }}
              className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
                    step.status === 'done'
                      ? 'bg-[#7fd99a]/15 text-[#7fd99a]'
                      : step.status === 'active'
                        ? 'bg-[#7fd0d9]/15 text-[#7fd0d9]'
                        : step.status === 'error'
                          ? 'bg-[#ff7e8b]/15 text-[#ff7e8b]'
                          : 'bg-white/5 text-white/35'
                  }`}
                >
                  {step.status === 'done' ? (
                    <Check className="h-3 w-3" />
                  ) : step.status === 'active' ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : step.status === 'error' ? (
                    <AlertCircle className="h-3 w-3" />
                  ) : (
                    <span>{idx + 1}</span>
                  )}
                </span>
                <span
                  className={`text-[13px] font-medium ${
                    step.status === 'pending' ? 'text-white/40' : 'text-white/90'
                  }`}
                >
                  {step.label}
                </span>
              </div>
              <span className="truncate text-[12px] text-white/45">{step.detail}</span>
            </motion.div>
          ))}
        </div>

        {/* Error state */}
        {error && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-[13px] text-[#ff99a4] backdrop-blur-sm">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="press shrink-0 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[12px] font-medium text-white hover:bg-white/[0.1]"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Ready card */}
        {readySummary && !error && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_SNAPPY}
            className="mt-4 rounded-lg border border-white/10 bg-[#1e1e1c] p-4"
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md bg-white/[0.03] px-3 py-2">
                <div className="text-[11px] uppercase tracking-wider text-white/45">Commits</div>
                <div className="mt-0.5 font-mono text-[15px] font-semibold text-white tabular-nums">
                  {formatCompactNumber(readySummary.totalCommits)}
                </div>
              </div>
              <div className="rounded-md bg-white/[0.03] px-3 py-2">
                <div className="text-[11px] uppercase tracking-wider text-white/45">All branches</div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[13px] font-medium text-white">
                  <GitBranch className="h-3.5 w-3.5 text-[#7fd0d9]" />
                  <span className="truncate">{readySummary.defaultBranch}</span>
                </div>
              </div>
              <div className="rounded-md bg-white/[0.03] px-3 py-2">
                <div className="text-[11px] uppercase tracking-wider text-white/45">Branches</div>
                <div className="mt-0.5 font-mono text-[15px] font-semibold text-white tabular-nums">
                  {readySummary.branches.length}
                </div>
              </div>
              <div className="rounded-md bg-white/[0.03] px-3 py-2">
                <div className="text-[11px] uppercase tracking-wider text-white/45">Size</div>
                <div className="mt-0.5 font-mono text-[15px] font-semibold text-white tabular-nums">
                  {formatCompactNumber(readySummary.totalFilesAtHead)} files
                </div>
              </div>
            </div>

            {startHere.length > 0 && (
              <div className="mt-3.5 border-t border-white/10 pt-3">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-white/50">
                  <Sparkles className="h-3 w-3 text-[#7fd0d9]" />
                  Start here
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {startHere.map((step) => (
                    <span
                      key={step.path}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-white/80 backdrop-blur-sm"
                    >
                      {step.path}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[12px] text-white/45">
                Last commit {formatShortDate(readySummary.lastCommitAt)} · {readySummary.totalAuthors}{' '}
                contributors
              </span>
              <button
                type="button"
                onClick={() => onOpenWorkspace(readySummary.repoId)}
                className="press inline-flex items-center gap-2 rounded-lg bg-[#7fd0d9] px-4 py-2 text-[13px] font-semibold text-[#0e1314] hover:brightness-105"
              >
                Open workspace
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
