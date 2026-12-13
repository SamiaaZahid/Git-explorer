import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  MessageSquareText,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { ChatMessage, ChatResponse } from '@git-explorer/shared';
import { api } from '../lib/api';
import { EASE_OUT_EXPO, useStream } from '../lib/motion';
import { AICitations } from './AICitations';
import { Markdown } from './Markdown';

export type ChatScope = 'repository' | 'commit' | 'module' | 'range';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  response?: ChatResponse;
}

interface ChatDockProps {
  repoId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: ChatScope;
  onScopeChange: (scope: ChatScope) => void;
  scopeContext?: string | null;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  onSelectCommit: (sha: string) => void;
}

const SCOPES: Array<{ id: ChatScope; label: string }> = [
  { id: 'repository', label: 'Repository' },
  { id: 'commit', label: 'Commit' },
  { id: 'module', label: 'Module' },
  { id: 'range', label: 'Range' },
];

export function ChatDock({
  repoId,
  open,
  onOpenChange,
  scope,
  onScopeChange,
  scopeContext,
  initialPrompt,
  onConsumeInitialPrompt,
  onSelectCommit,
}: ChatDockProps) {
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [asking, setAsking] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // `/` shortcut to open dock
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
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        onOpenChange(true);
      } else if (e.key === 'Escape' && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  const sendQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || asking) return;

    const scopedQuestion =
      scope !== 'repository' && scopeContext
        ? `[Scope: ${scope} ${scopeContext}] ${q}`
        : q;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: new Date().toISOString(),
    };

    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    setInput('');
    setAsking(true);

    try {
      const history: ChatMessage[] = nextTurns.slice(-8).map((t) => ({
        role: t.role,
        content: t.content,
        timestamp: t.timestamp,
      }));

      const res = await api.askQuestion(repoId, {
        question: scopedQuestion,
        history,
      });

      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          timestamp: new Date().toISOString(),
          response: res,
        },
      ]);
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? `Error: ${err.message}` : 'Failed to answer question.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && open) {
      sendQuestion(initialPrompt);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, asking]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
      <AnimatePresence mode="wait">
        {!open ? (
          <motion.button
            key="dock-pill"
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.94 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            type="button"
            onClick={() => onOpenChange(true)}
            className="press material pointer-events-auto flex items-center gap-2.5 rounded-full border border-[var(--line)] px-4 py-2.5 text-[13px] font-medium text-[var(--ink)] shadow-[var(--shadow-pop)] hover:border-[var(--line-2)]"
          >
            <Sparkles className="h-4 w-4 text-[var(--brand)]" />
            <span>Ask with receipts</span>
            <kbd className="rounded-full bg-[var(--surface-2)]/80 px-2 py-0.5 font-mono text-[10.5px] text-[var(--ink-3)]">
              /
            </kbd>
          </motion.button>
        ) : (
          <motion.div
            key="dock-drawer"
            initial={{ opacity: 0, y: 22, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            style={{ transformOrigin: 'bottom center' }}
            className="material-thick pointer-events-auto relative flex h-[500px] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-[var(--line)] shadow-[var(--shadow-pop)]"
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-[var(--brand)]" />
                <span className="text-[13px] font-semibold text-[var(--ink)]">
                  Ask with receipts
                </span>
                {scopeContext && scope !== 'repository' && (
                  <span className="max-w-[160px] truncate rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--brand)]">
                    {scopeContext}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="flex rounded-full border border-[var(--line)] bg-[var(--surface-2)]/70 p-0.5 text-[11px]">
                  {SCOPES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onScopeChange(s.id)}
                      className={`rounded-full px-2.5 py-0.5 font-medium transition-colors ${
                        scope === s.id
                          ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                          : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close Ask drawer"
                  className="press rounded-full p-1.5 text-[var(--ink-3)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div
              ref={scrollRef}
              data-lenis-prevent
              className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
            >
              {turns.length === 0 && (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Sparkles className="h-6 w-6 text-[var(--brand)]" />
                  <p className="mt-2 text-[13.5px] font-medium text-[var(--ink)]">
                    Ask anything about this repository&apos;s history
                  </p>
                  <p className="mt-1 max-w-[380px] text-[12px] text-[var(--ink-3)]">
                    Every commit SHA and file path in the answer is verified against the repository
                    index.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                    {[
                      'What changed most recently?',
                      'Which files are the main entry points?',
                      'Who are the top contributors?',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => sendQuestion(preset)}
                        className="press rounded-full border border-[var(--line)] bg-[var(--surface-2)]/70 px-3 py-1 text-[11.5px] text-[var(--ink-2)] hover:border-[var(--line-2)] hover:text-[var(--ink)]"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {turns.map((turn, idx) => {
                const isLatestAssistant =
                  turn.role === 'assistant' && idx === turns.length - 1;
                return (
                  <AssistantOrUserTurn
                    key={turn.id}
                    turn={turn}
                    stream={isLatestAssistant}
                    copied={copiedId === turn.id}
                    onCopy={() => handleCopy(turn.id, turn.content)}
                    onSelectCommit={onSelectCommit}
                  />
                );
              })}

              {asking && (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 px-3.5 py-2.5 text-[12px] text-[var(--ink-2)]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--brand)]" />
                  Searching git evidence &amp; verifying citations…
                </div>
              )}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendQuestion(input);
              }}
              className="flex items-center gap-2 border-t border-[var(--line)] bg-[var(--surface)]/55 px-3 py-2.5 backdrop-blur-md"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={`Ask about ${scope}…`}
                className="min-w-0 flex-1 bg-transparent px-2 text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={asking || !input.trim()}
                className="press inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--brand)] text-[var(--brand-ink)] hover:brightness-105 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AssistantOrUserTurn({
  turn,
  stream,
  copied,
  onCopy,
  onSelectCommit,
}: {
  turn: ChatTurn;
  stream: boolean;
  copied: boolean;
  onCopy: () => void;
  onSelectCommit: (sha: string) => void;
}) {
  const displayContent = turn.content.replace(/^INSUFFICIENT_EVIDENCE:\s*/i, '');
  const { shown, done } = useStream(displayContent, stream, 3, 28);

  if (turn.role === 'user') {
    return (
      <div className="ml-auto max-w-[82%] rounded-2xl border border-[var(--line)] bg-[var(--surface-2)]/75 px-3.5 py-2 text-[13px] text-[var(--ink)] backdrop-blur-sm">
        {turn.content}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]/65 p-3.5 backdrop-blur-sm">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-3)]">
          {turn.response?.mode === 'llm'
            ? turn.response.modelUsed || 'LLM'
            : 'Grounded index'}
        </span>
        <button
          type="button"
          onClick={onCopy}
          aria-label="Copy answer"
          className="press inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--ink-3)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
        >
          {copied ? <Check className="h-3 w-3 text-[var(--ok)]" /> : <Copy className="h-3 w-3" />}
        </button>
      </div>

      <Markdown content={shown} />
      {!done && <span className="caret" />}

      {turn.response && done && (
        <AICitations
          citations={turn.response.verification.citations}
          evidence={turn.response.evidence}
          onSelectCommit={onSelectCommit}
        />
      )}
    </div>
  );
}
