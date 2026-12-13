import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ExternalLink,
  GitBranch,
  MessageSquareText,
  Moon,
  Search,
  Settings2,
  Sun,
} from 'lucide-react';
import type { RepoSummary } from '@git-explorer/shared';
import { Logo } from './Logo';
import { parseRepoDisplay } from '../lib/format';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '../lib/motion';

export type WorkspaceTab = 'history' | 'modules' | 'insights';

export function Loader({
  label = 'Loading repository…',
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  return (
    <motion.div
      role="status"
      aria-label={label}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
      className={`flex items-center justify-center px-6 text-[var(--ink)] ${
        compact ? 'min-h-[380px] h-full w-full py-16' : 'min-h-screen bg-[var(--bg)]'
      }`}
    >
      <div className="relative flex items-center justify-center">
        <motion.div
          animate={{ scale: [1, 1.2, 1], opacity: [0.2, 0.44, 0.2] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          className={`absolute rounded-full blur-2xl ${compact ? 'h-16 w-16' : 'h-28 w-28'}`}
          style={{ backgroundColor: 'var(--brand)' }}
        />
        <Logo size={compact ? 64 : 96} animated thick className="relative" />
      </div>
    </motion.div>
  );
}

interface TopBarProps {
  summary: RepoSummary;
  activeTab: WorkspaceTab;
  theme: 'dark' | 'light';
  onTabChange: (tab: WorkspaceTab) => void;
  onBackToLanding: () => void;
  onOpenPalette: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onOpenAsk: () => void;
}

const TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'history', label: 'History' },
  { id: 'modules', label: 'Modules' },
  { id: 'insights', label: 'Insights' },
];

export function TopBar({
  summary,
  activeTab,
  theme,
  onTabChange,
  onBackToLanding,
  onOpenPalette,
  onOpenSettings,
  onToggleTheme,
  onOpenAsk,
}: TopBarProps) {
  const { owner, name } = parseRepoDisplay(summary.source, summary.name);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [owner]);

  const showOwnerAvatar = Boolean(owner && owner !== 'local');
  const repoHref = /^https?:\/\//i.test(summary.source)
    ? summary.source.replace(/\.git$/i, '')
    : owner !== 'local'
      ? `https://github.com/${owner}/${name}`
      : null;

  return (
    <header className="material sticky top-0 z-40 border-b border-[var(--line)]">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4 md:px-6">
        {/* Left: Icon-only Brand Logo (back to landing) + GitHub owner avatar & repo link + branch tag */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToLanding}
            aria-label="Back to Git History Explorer home"
            title="Back to Git History Explorer home"
            className="press flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--ink)] hover:bg-[var(--hover)]"
          >
            <Logo size={20} />
          </button>

          <span aria-hidden="true" className="h-4 w-px bg-[var(--line-2)]" />

          <div className="flex min-w-0 items-center gap-2">
            {showOwnerAvatar && (
              !avatarFailed ? (
                <img
                  src={`https://github.com/${encodeURIComponent(owner)}.png?size=40`}
                  alt={owner}
                  onError={() => setAvatarFailed(true)}
                  className="h-5 w-5 shrink-0 rounded-full object-cover ring-1 ring-[var(--line-2)]"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] font-mono text-[10px] font-semibold uppercase text-[var(--ink-2)] ring-1 ring-[var(--line-2)]"
                >
                  {owner.slice(0, 1)}
                </span>
              )
            )}
            {repoHref ? (
              <a
                href={repoHref}
                target="_blank"
                rel="noreferrer"
                title={`Open ${owner}/${name} on GitHub`}
                className="press group inline-flex min-w-0 items-center gap-1.5 rounded-xl px-2 py-1 font-mono text-[12.5px] font-medium text-[var(--ink)] hover:bg-[var(--hover)]"
              >
                <span className="truncate">
                  <span className="text-[var(--ink-3)]">{owner} / </span>
                  {name}
                </span>
                <ExternalLink className="h-3 w-3 shrink-0 text-[var(--ink-3)] transition-colors group-hover:text-[var(--brand)]" />
              </a>
            ) : (
              <span className="truncate px-1 font-mono text-[12.5px] font-medium text-[var(--ink)]">
                <span className="text-[var(--ink-3)]">{owner} / </span>
                {name}
              </span>
            )}
            <span className="hidden shrink-0 items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface-2)]/80 px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-2)] backdrop-blur-sm md:inline-flex">
              <GitBranch className="h-3 w-3 text-[var(--brand)]" />
              {summary.defaultBranch}
            </span>
          </div>
        </div>

        {/* Center: Pill switcher */}
        <nav
          aria-label="Workspace views"
          className="flex items-center rounded-full border border-[var(--line)] bg-[var(--surface)] p-1 shadow-xs"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`relative rounded-full px-3.5 py-1 text-[12.5px] font-medium transition-colors ${
                  active ? 'text-[var(--ink)]' : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="tab-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-full bg-[var(--surface-2)] shadow-xs ring-1 ring-[var(--line-2)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Search, Settings, Theme, Ask */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenPalette}
            title="Search repository (Ctrl+K / Cmd+K)"
            className="press inline-flex h-8 items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)]/80 px-3 text-[12px] text-[var(--ink-2)] backdrop-blur-sm hover:border-[var(--line-2)] hover:text-[var(--ink)]"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Search</span>
            <kbd className="rounded-full bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-3)]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title="LLM & Runtime Settings"
            className="press inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)]/80 text-[var(--ink-2)] backdrop-blur-sm hover:border-[var(--line-2)] hover:text-[var(--ink)]"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="press inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--surface)]/80 text-[var(--ink-2)] backdrop-blur-sm hover:border-[var(--line-2)] hover:text-[var(--ink)]"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onOpenAsk}
            className="press inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--brand)] px-3.5 text-[12.5px] font-semibold text-[var(--brand-ink)] hover:brightness-105"
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Ask</span>
          </button>
        </div>
      </div>
    </header>
  );
}
