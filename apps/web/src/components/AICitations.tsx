import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, FileCode2, GitCommitHorizontal, XCircle } from 'lucide-react';
import type { ChatCitation, EvidenceSnippet } from '@git-explorer/shared';

interface CitationPillProps {
  citation: ChatCitation;
  evidence?: EvidenceSnippet;
  onSelectCommit?: (sha: string) => void;
}

function CitationPill({ citation, evidence, onSelectCommit }: CitationPillProps) {
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  const label =
    citation.kind === 'commit'
      ? citation.sha?.slice(0, 7) || citation.raw
      : citation.path || citation.raw;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (citation.sha && onSelectCommit) {
            onSelectCommit(citation.sha);
          }
        }}
        onMouseEnter={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setCoords({ x: rect.left + rect.width / 2, y: rect.top });
        }}
        onMouseLeave={() => setCoords(null)}
        className={`press inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] backdrop-blur-sm ${
          citation.verified
            ? 'border-[var(--line)] bg-[var(--surface-2)]/70 text-[var(--brand)] hover:border-[var(--line-2)]'
            : 'border-[var(--line)] bg-[var(--surface-2)]/50 text-[var(--err)]'
        }`}
      >
        {citation.kind === 'commit' ? (
          <GitCommitHorizontal className="h-3 w-3 shrink-0" />
        ) : (
          <FileCode2 className="h-3 w-3 shrink-0" />
        )}
        <span className="max-w-[170px] truncate">{label}</span>
        {citation.verified ? (
          <CheckCircle2 className="h-2.5 w-2.5 shrink-0 text-[var(--ok)]" />
        ) : (
          <XCircle className="h-2.5 w-2.5 shrink-0 text-[var(--err)]" />
        )}
      </button>

      {coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              left: `${Math.min(window.innerWidth - 300, Math.max(12, coords.x - 140))}px`,
              top: `${Math.max(12, coords.y - 8)}px`,
            }}
            className="pointer-events-none fixed z-[100] w-[280px] -translate-y-full rounded-xl border border-[var(--line-2)] bg-[var(--surface-2)] p-3 text-left shadow-[var(--shadow-pop)]"
          >
            <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
              <span className="text-[var(--brand)]">{citation.kind}</span>
              <span className={citation.verified ? 'text-[var(--ok)]' : 'text-[var(--err)]'}>
                {citation.verified ? 'Verified receipt' : citation.reason || 'Unverified'}
              </span>
            </div>
            {evidence ? (
              <>
                <div className="mt-1.5 text-[12px] font-semibold text-[var(--ink)]">
                  {evidence.title}
                </div>
                <p className="mt-1 line-clamp-3 font-mono text-[11px] leading-[16px] text-[var(--ink-2)]">
                  {evidence.excerpt}
                </p>
              </>
            ) : (
              <div className="mt-1.5 font-mono text-[11px] text-[var(--ink-2)]">
                {citation.raw}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

interface AICitationsProps {
  citations: ChatCitation[];
  evidence: EvidenceSnippet[];
  onSelectCommit?: (sha: string) => void;
}

export function AICitations({ citations, evidence, onSelectCommit }: AICitationsProps) {
  if (citations.length === 0) return null;

  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[var(--line)]/60 pt-2.5">
      {citations.map((c, idx) => {
        const match = evidence.find(
          (ev) =>
            (c.sha && ev.sha && ev.sha.startsWith(c.sha)) ||
            (c.path && ev.path === c.path),
        );
        return (
          <CitationPill
            key={`${c.raw}-${idx}`}
            citation={c}
            evidence={match}
            onSelectCommit={onSelectCommit}
          />
        );
      })}
    </div>
  );
}
