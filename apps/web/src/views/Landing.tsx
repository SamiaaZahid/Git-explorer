import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, History, Settings2 } from 'lucide-react';
import type {
  AnalysisProgress,
  LearningPath,
  RepoListItem,
  RepoSummary,
} from '@git-explorer/shared';
import { AsciiDitherBackground } from '../components/AsciiDitherBackground';
import { HalftoneWordmarkFooter } from '../components/HalftoneWordmarkFooter';
import { IntakePanel } from '../components/Intake';
import { LandingFeatures } from '../components/LandingFeatures';
import { Logo } from '../components/Logo';
import { EASE_OUT_EXPO } from '../lib/motion';

const SAMPLE_REPOS = [
  { label: 'expressjs/express', url: 'https://github.com/expressjs/express' },
  { label: 'pallets/flask', url: 'https://github.com/pallets/flask' },
  { label: 'vitejs/vite', url: 'https://github.com/vitejs/vite' },
];

interface LandingProps {
  repos: RepoListItem[];
  progress: AnalysisProgress | null;
  isAnalyzing: boolean;
  analyzeError: string | null;
  readySummary: RepoSummary | null;
  readyLearningPath: LearningPath | null;
  onAnalyze: (source: string, forceRefresh?: boolean) => void;
  onOpenWorkspace: (repoId: string) => void;
  onOpenSettings: () => void;
}

export function Landing({
  repos,
  progress,
  isAnalyzing,
  analyzeError,
  readySummary,
  readyLearningPath,
  onAnalyze,
  onOpenWorkspace,
  onOpenSettings,
}: LandingProps) {
  const [urlInput, setUrlInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onAnalyze(trimmed);
  };

  const handleSample = (sampleUrl: string) => {
    setUrlInput(sampleUrl);
    onAnalyze(sampleUrl);
  };

  const readyRepos = repos.filter((r) => r.stage === 'ready');

  return (
    <div className="dark min-h-screen bg-[#0b0b0a] text-[#e9e4da]">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b0b0a]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between px-5 md:px-8">
          <div className="flex items-center gap-2.5 text-white">
            <Logo size={20} />
            <span className="text-[15px] font-semibold tracking-[-0.02em]">
              Git History Explorer
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              title="LLM & Runtime Settings"
              className="press inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/70 backdrop-blur-md hover:border-white/20 hover:text-white"
            >
              <Settings2 className="h-4 w-4" />
            </button>
            <a
              href="https://github.com/expressjs/express"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub repository"
              className="press inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/70 backdrop-blur-md hover:border-white/20 hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
              </svg>
            </a>
            <button
              type="button"
              onClick={() => handleSample(SAMPLE_REPOS[0]!.url)}
              className="press inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-[12px] font-medium text-white backdrop-blur-md hover:border-white/25 hover:bg-white/[0.1]"
            >
              Try the demo repo
              <ArrowRight className="h-3.5 w-3.5 text-[#7fd0d9]" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Stage */}
      <section className="hero-bg grain relative overflow-hidden border-b border-white/10 pb-24 pt-20 md:pt-28">
        <AsciiDitherBackground
          className="absolute inset-0 h-full w-full"
          ink="#d8d4c8"
          opacity={0.3}
        />

        <div className="relative z-10 mx-auto max-w-[820px] px-5 text-center md:px-8">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-white/65">
              <span className="h-1.5 w-1.5 rounded-full bg-[#7fd0d9]" />
              01 / REPOSITORY INTAKE
            </span>

            <h1 className="mt-6 text-[40px] font-semibold leading-[1.04] tracking-[-0.035em] text-white sm:text-[54px] md:text-[62px]">
              Trace every commit,{' '}
              <span className="text-white/45">see how the code grew.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-[560px] text-[15px] leading-[23px] text-white/65 md:text-[16px]">
              Point Git History Explorer at any remote URL or local folder. Inspect branch lanes,
              trace module imports, spot churn hotspots, and ask questions backed by real commit
              receipts.
            </p>
          </motion.div>

          {/* Glass Pill URL Input */}
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08, duration: 0.45, ease: EASE_OUT_EXPO }}
            className="mx-auto mt-9 max-w-[660px]"
          >
            <div className="gborder gborder-thick flex items-center gap-2 rounded-full bg-[#141413]/75 p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-md">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://github.com/expressjs/express or D:\path\to\repo"
                aria-label="Repository URL or local path"
                className="min-w-0 flex-1 bg-transparent px-4 py-2 font-mono text-[13px] text-white placeholder:text-white/35 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isAnalyzing || !urlInput.trim()}
                className="press inline-flex shrink-0 items-center gap-2 rounded-full bg-[#7fd0d9] px-5 py-2.5 text-[13px] font-semibold text-[#0e1314] hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isAnalyzing ? 'Analyzing…' : 'Analyze'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </motion.form>

          {/* Sample Repo Pills */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.14, duration: 0.4 }}
            className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[12px]"
          >
            <span className="text-white/40">Try:</span>
            {SAMPLE_REPOS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                disabled={isAnalyzing}
                onClick={() => handleSample(sample.url)}
                className="press rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-white/75 backdrop-blur-sm hover:border-white/25 hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
              >
                {sample.label}
              </button>
            ))}
          </motion.div>

          {/* Previously indexed repos */}
          {readyRepos.length > 0 && !isAnalyzing && !readySummary && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] text-white/40">
                <History className="h-3 w-3" />
                Recent:
              </span>
              {readyRepos.slice(0, 4).map((repo) => (
                <button
                  key={repo.repoId}
                  type="button"
                  onClick={() => onOpenWorkspace(repo.repoId)}
                  className="press rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-white/80 backdrop-blur-sm hover:border-white/25 hover:text-white"
                >
                  {repo.name} ({repo.totalCommits})
                </button>
              ))}
            </div>
          )}

          {/* Intake Progress & Ready Card */}
          <IntakePanel
            source={urlInput}
            progress={progress}
            isAnalyzing={isAnalyzing}
            error={analyzeError}
            readySummary={readySummary}
            readyLearningPath={readyLearningPath}
            onOpenWorkspace={onOpenWorkspace}
            onRetry={() => {
              if (urlInput.trim()) onAnalyze(urlInput.trim(), true);
            }}
          />
        </div>
      </section>

      {/* 02 / THE WORKSPACE Sticky Stack */}
      <LandingFeatures />

      {/* Interactive Halftone Wordmark Footer */}
      <HalftoneWordmarkFooter
        preset="night"
        onTryDemo={() => handleSample(SAMPLE_REPOS[0]!.url)}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
}
