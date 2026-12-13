import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Code2, GitCommitHorizontal, Search, X } from 'lucide-react';
import type { SearchHit } from '@git-explorer/shared';
import { api } from '../lib/api';
import { formatRelativeTime } from '../lib/format';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../lib/motion';
import { Logo } from './Logo';

interface CommandPaletteProps {
  repoId: string;
  open: boolean;
  onClose: () => void;
  onSelectCommit: (sha: string) => void;
}

export function CommandPalette({
  repoId,
  open,
  onClose,
  onSelectCommit,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [pickaxe, setPickaxe] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
      setHits([]);
      setActiveIdx(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setHits([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      api
        .searchRepo(repoId, q, pickaxe, 25)
        .then((res) => {
          if (!cancelled) {
            setHits(res.hits);
            setActiveIdx(0);
          }
        })
        .catch(() => {
          if (!cancelled) setHits([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [repoId, query, pickaxe, open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(Math.max(0, hits.length - 1), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && hits[activeIdx]) {
      e.preventDefault();
      onSelectCommit(hits[activeIdx].sha);
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-20 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={SPRING_SNAPPY}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="gborder material-thick w-full max-w-[640px] overflow-hidden rounded-2xl shadow-[var(--shadow-pop)]"
          >
            {/* Input row */}
            <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  pickaxe
                    ? 'Search code diffs with git -S pickaxe…'
                    : 'Search commits, messages, authors, or file paths…'
                }
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPickaxe((v) => !v)}
                className={`press inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] ${
                  pickaxe
                    ? 'border-[var(--line-2)] bg-[var(--surface-2)] text-[var(--brand)]'
                    : 'border-[var(--line)] bg-[var(--surface-2)]/60 text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                <Code2 className="h-3 w-3" />
                Pickaxe -S
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close search"
                className="rounded-full p-1.5 text-[var(--ink-3)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Results */}
            <div className="max-h-[380px] overflow-y-auto p-2">
              <AnimatePresence mode="wait">
                {loading ? (
                  <motion.div
                    key="palette-loading"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="flex flex-col items-center justify-center py-8"
                  >
                    <Logo size={20} animated />
                    <span className="mt-2.5 font-mono text-[11.5px] text-[var(--ink-3)]">
                      Searching repository…
                    </span>
                  </motion.div>
                ) : !query.trim() ? (
                  <motion.div
                    key="palette-idle"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="px-3 py-8 text-center text-[12.5px] text-[var(--ink-3)]"
                  >
                    Type to search commits &amp; files, or toggle{' '}
                    <span className="font-mono text-[var(--brand)]">Pickaxe -S</span> to search
                    inside code diffs.
                  </motion.div>
                ) : hits.length === 0 ? (
                  <motion.div
                    key="palette-empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="px-3 py-8 text-center text-[12.5px] text-[var(--ink-3)]"
                  >
                    No matches for &ldquo;{query}&rdquo;.
                  </motion.div>
                ) : (
                  <motion.div
                    key="palette-hits"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="space-y-1"
                  >
                    {hits.map((hit, idx) => (
                      <button
                        key={hit.sha}
                        type="button"
                        onClick={() => {
                          onSelectCommit(hit.sha);
                          onClose();
                        }}
                        className={`row-pill flex w-full items-center justify-between gap-3 px-3 py-2 text-left ${
                          idx === activeIdx ? 'bg-[var(--surface-2)]' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <GitCommitHorizontal className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11.5px] text-[var(--brand)]">
                                {hit.shortSha}
                              </span>
                              <span className="truncate text-[13px] font-medium text-[var(--ink)]">
                                {hit.subject}
                              </span>
                            </div>
                            {hit.matchedFiles.length > 0 && (
                              <div className="truncate font-mono text-[11px] text-[var(--ink-3)]">
                                {hit.matchedFiles.slice(0, 3).join(', ')}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--ink-3)]">
                          {formatRelativeTime(hit.authoredAt)}
                        </span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
