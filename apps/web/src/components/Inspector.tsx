import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  FileCode2,
  GitCommitHorizontal,
  MessageSquareText,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CommitDetail,
  CommitDiffResponse,
  FileDiff,
} from '@git-explorer/shared';
import { api } from '../lib/api';
import { formatRelativeTime, formatShortDate } from '../lib/format';
import { useStream } from '../lib/motion';

interface CiteChipProps {
  label: string;
  kind: 'commit' | 'file';
  onClick?: () => void;
}

export function CiteChip({ label, kind, onClick }: CiteChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface-2)]/70 px-2.5 py-0.5 font-mono text-[11px] text-[var(--brand)] backdrop-blur-sm hover:border-[var(--line-2)]"
    >
      {kind === 'commit' ? (
        <GitCommitHorizontal className="h-3 w-3" />
      ) : (
        <FileCode2 className="h-3 w-3" />
      )}
      <span className="max-w-[200px] truncate">{label}</span>
    </button>
  );
}

interface InspectorProps {
  repoId: string;
  sha: string | null;
  onClose: () => void;
  onSelectCommit: (sha: string) => void;
  onAskAboutCommit: (sha: string, subject: string) => void;
}

export function Inspector({
  repoId,
  sha,
  onClose,
  onSelectCommit,
  onAskAboutCommit,
}: InspectorProps) {
  const [tab, setTab] = useState<'explain' | 'files'>('explain');
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [diff, setDiff] = useState<CommitDiffResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [copiedSha, setCopiedSha] = useState(false);

  const [aiExplain, setAiExplain] = useState<string | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  useEffect(() => {
    if (!sha) {
      setDetail(null);
      setDiff(null);
      setAiExplain(null);
      return;
    }

    let cancelled = false;
    setLoadingDetail(true);
    setDiff(null);
    setAiExplain(null);
    setExpandedFiles({});

    api
      .getCommitDetail(repoId, sha)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          // Auto-expand first 2 files
          const init: Record<string, boolean> = {};
          res.files.slice(0, 2).forEach((f) => {
            init[f.path] = true;
          });
          setExpandedFiles(init);
        }
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId, sha]);

  useEffect(() => {
    if (tab !== 'files' || !sha || diff) return;
    let cancelled = false;
    setLoadingDiff(true);
    api
      .getCommitDiff(repoId, sha)
      .then((res) => {
        if (!cancelled) setDiff(res);
      })
      .catch(() => {
        if (!cancelled) setDiff(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDiff(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repoId, sha, tab, diff]);

  const fallbackNarrative = detail
    ? `Commit ${detail.shortSha} by ${detail.authorName} touches ${detail.filesChangedCount} file${
        detail.filesChangedCount === 1 ? '' : 's'
      } (+${detail.additions} / -${detail.deletions}). ${
        detail.body?.trim()
          ? detail.body.trim()
          : `Primary changes land in ${detail.files
              .slice(0, 3)
              .map((f) => f.path)
              .join(', ')}.`
      }`
    : '';

  const streamText = aiExplain ?? fallbackNarrative;
  const { shown, done } = useStream(streamText, Boolean(detail), 1, 40);

  const handleExplainWithAi = async () => {
    if (!detail || loadingAi) return;
    setLoadingAi(true);
    try {
      const res = await api.askQuestion(repoId, {
        question: `Explain commit ${detail.sha} (${detail.subject}) and its impact on the changed files.`,
      });
      setAiExplain(res.answer);
    } catch {
      // keep fallback narrative
    } finally {
      setLoadingAi(false);
    }
  };

  const handleCopySha = () => {
    if (!detail) return;
    navigator.clipboard.writeText(detail.sha);
    setCopiedSha(true);
    setTimeout(() => setCopiedSha(false), 1500);
  };

  if (!sha) return null;

  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-l border-[var(--line)] bg-[var(--surface)] lg:w-[470px]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopySha}
            className="press inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-2)]/75 px-2.5 py-0.5 font-mono text-[11.5px] text-[var(--brand)] hover:border-[var(--line-2)]"
            title="Copy full SHA"
          >
            <span>{sha.slice(0, 7)}</span>
            {copiedSha ? <Check className="h-3 w-3 text-[var(--ok)]" /> : <Copy className="h-3 w-3" />}
          </button>
          {detail && (
            <span className="font-mono text-[11px] text-[var(--ink-3)]">
              {formatRelativeTime(detail.authoredAt)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {detail && (
            <button
              type="button"
              onClick={() => onAskAboutCommit(detail.sha, detail.subject)}
              className="press inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface-2)]/75 px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              <MessageSquareText className="h-3 w-3 text-[var(--brand)]" />
              Ask
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="press inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-3)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Commit title & tabs */}
      {loadingDetail ? (
        <div className="space-y-3 p-4">
          <div className="skeleton h-5 w-3/4" />
          <div className="skeleton h-4 w-1/2" />
          <div className="skeleton h-24 w-full" />
        </div>
      ) : detail ? (
        <>
          <div className="border-b border-[var(--line)] px-4 py-3.5">
            <h3 className="text-[15px] font-semibold leading-[21px] text-[var(--ink)]">
              {detail.subject}
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--ink-2)]">
              <span className="font-medium text-[var(--ink)]">{detail.authorName}</span>
              <span>·</span>
              <span>{formatShortDate(detail.authoredAt)}</span>
              <span>·</span>
              <span className="font-mono text-[11px]">
                <span className="text-[var(--ok)]">+{detail.additions}</span>{' '}
                <span className="text-[var(--err)]">-{detail.deletions}</span>
              </span>
            </div>

            {detail.refs.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {detail.refs.map((r) => (
                  <span
                    key={r}
                    className="rounded-full border border-[var(--line)] bg-[var(--surface-2)]/80 px-2 py-0.5 font-mono text-[10.5px] text-[var(--brand)]"
                  >
                    {r}
                  </span>
                ))}
              </div>
            )}

            {/* Sub-tabs */}
            <div className="mt-3.5 flex gap-1 rounded-lg bg-[var(--surface-2)] p-1">
              <button
                type="button"
                onClick={() => setTab('explain')}
                className={`flex-1 rounded-md py-1 text-[12px] font-medium transition-colors ${
                  tab === 'explain'
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                Explain
              </button>
              <button
                type="button"
                onClick={() => setTab('files')}
                className={`flex-1 rounded-md py-1 text-[12px] font-medium transition-colors ${
                  tab === 'files'
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                Files ({detail.filesChangedCount})
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {tab === 'explain' ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
                      <Sparkles className="h-3 w-3 text-[var(--brand)]" />
                      Commit Summary
                    </span>
                    {!aiExplain && (
                      <button
                        type="button"
                        onClick={handleExplainWithAi}
                        disabled={loadingAi}
                        className="press rounded-full border border-[var(--line)] bg-[var(--surface)]/80 px-2.5 py-0.5 text-[11px] font-medium text-[var(--brand)] hover:border-[var(--line-2)] disabled:opacity-50"
                      >
                        {loadingAi ? 'Thinking…' : 'Deep explain'}
                      </button>
                    )}
                  </div>
                  <p className="whitespace-pre-wrap text-[13px] leading-[20px] text-[var(--ink)]">
                    {shown}
                    {!done && <span className="caret" />}
                  </p>
                </div>

                {/* Verified Citations / Receipts */}
                <div>
                  <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
                    Verified Receipts
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <CiteChip label={detail.shortSha} kind="commit" />
                    {detail.parents.map((p) => (
                      <CiteChip
                        key={p}
                        label={`parent:${p.slice(0, 7)}`}
                        kind="commit"
                        onClick={() => onSelectCommit(p)}
                      />
                    ))}
                    {detail.files.slice(0, 8).map((f) => (
                      <CiteChip
                        key={f.path}
                        label={f.path}
                        kind="file"
                        onClick={() => setTab('files')}
                      />
                    ))}
                  </div>
                </div>

                {/* File quick list */}
                <div>
                  <div className="mb-2 font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
                    Changed Files
                  </div>
                  <div className="space-y-1">
                    {detail.files.map((f) => (
                      <button
                        key={f.path}
                        type="button"
                        onClick={() => {
                          setExpandedFiles((prev) => ({ ...prev, [f.path]: true }));
                          setTab('files');
                        }}
                        className="row-pill flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`w-4 shrink-0 font-mono text-[11px] font-semibold ${
                              f.status === 'A'
                                ? 'text-[var(--ok)]'
                                : f.status === 'D'
                                  ? 'text-[var(--err)]'
                                  : 'text-[var(--warn)]'
                            }`}
                          >
                            {f.status}
                          </span>
                          <span className="truncate font-mono text-[11.5px] text-[var(--ink)]">
                            {f.path}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums">
                          <span className="text-[var(--ok)]">+{f.additions}</span>{' '}
                          <span className="text-[var(--err)]">-{f.deletions}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {loadingDiff ? (
                  <div className="space-y-2">
                    <div className="skeleton h-10 w-full" />
                    <div className="skeleton h-32 w-full" />
                  </div>
                ) : diff && diff.files.length > 0 ? (
                  diff.files.map((file) => (
                    <DiffFileBlock
                      key={file.path}
                      file={file}
                      expanded={Boolean(expandedFiles[file.path])}
                      onToggle={() =>
                        setExpandedFiles((prev) => ({
                          ...prev,
                          [file.path]: !prev[file.path],
                        }))
                      }
                    />
                  ))
                ) : (
                  <p className="text-[13px] text-[var(--ink-3)]">No diff hunks available.</p>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="p-4 text-[13px] text-[var(--ink-3)]">Commit details unavailable.</div>
      )}
    </aside>
  );
}

function DiffFileBlock({
  file,
  expanded,
  onToggle,
}: {
  file: FileDiff;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--bg)]">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 bg-[var(--surface-2)] px-3 py-2 text-left hover:bg-[var(--hover)]"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
          )}
          <span className="truncate font-mono text-[11.5px] font-medium text-[var(--ink)]">
            {file.path}
          </span>
        </div>
        <span className="shrink-0 font-mono text-[11px] tabular-nums">
          <span className="text-[var(--ok)]">+{file.additions}</span>{' '}
          <span className="text-[var(--err)]">-{file.deletions}</span>
        </span>
      </button>

      {expanded && (
        <div className="overflow-x-auto font-mono text-[11px] leading-[17px]">
          {file.isBinary ? (
            <div className="px-3 py-2 text-[var(--ink-3)]">Binary file changed</div>
          ) : file.hunks.length === 0 ? (
            <div className="px-3 py-2 text-[var(--ink-3)]">No textual diff lines</div>
          ) : (
            <table className="w-full border-collapse">
              <tbody>
                {file.hunks.map((hunk, hIdx) => (
                  <HunkRows key={hIdx} hunk={hunk} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

function HunkRows({ hunk }: { hunk: FileDiff['hunks'][number] }) {
  return (
    <>
      <tr className="bg-[var(--surface-2)]/70 text-[var(--ink-3)]">
        <td colSpan={3} className="px-2.5 py-1 text-[10.5px]">
          {hunk.header}
        </td>
      </tr>
      {hunk.lines.map((line, idx) => {
        const bg =
          line.type === 'add'
            ? 'bg-[var(--diff-add)] text-[var(--diff-add-ink)]'
            : line.type === 'delete'
              ? 'bg-[var(--diff-del)] text-[var(--diff-del-ink)]'
              : 'text-[var(--ink-2)]';
        const prefix = line.type === 'add' ? '+' : line.type === 'delete' ? '-' : ' ';

        return (
          <tr key={idx} className={bg}>
            <td className="w-9 select-none border-r border-[var(--line)]/50 px-1.5 text-right text-[10px] opacity-55">
              {line.oldLineNumber ?? ''}
            </td>
            <td className="w-9 select-none border-r border-[var(--line)]/50 px-1.5 text-right text-[10px] opacity-55">
              {line.newLineNumber ?? ''}
            </td>
            <td className="whitespace-pre px-2.5 py-0.5">
              <span className="mr-1.5 select-none opacity-65">{prefix}</span>
              {line.content}
            </td>
          </tr>
        );
      })}
    </>
  );
}
