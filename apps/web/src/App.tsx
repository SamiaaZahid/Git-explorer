import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type {
  AnalysisProgress,
  LearningPath,
  RepoListItem,
  RepoSummary,
} from '@git-explorer/shared';
import { api } from './lib/api';
import { EASE_OUT_EXPO, useLenisScroll } from './lib/motion';
import { Loader, TopBar, type WorkspaceTab } from './components/Shell';
import { Logo } from './components/Logo';
import { ChatDock, type ChatScope } from './components/ChatDock';
import { CommandPalette } from './components/CommandPalette';
import { RangeSummary } from './components/RangeSummary';
import { Settings } from './components/Settings';
import { Landing } from './views/Landing';
import { History } from './views/History';
import { Modules } from './views/Modules';
import { Insights } from './views/Insights';

export function App() {
  const [repos, setRepos] = useState<RepoListItem[]>([]);
  const [activeRepoId, setActiveRepoId] = useState<string | null>(null);
  const [summary, setSummary] = useState<RepoSummary | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('history');
  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [initialSplash, setInitialSplash] = useState(true);
  const [bootingWorkspace, setBootingWorkspace] = useState(false);

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [readySummary, setReadySummary] = useState<RepoSummary | null>(null);
  const [readyLearningPath, setReadyLearningPath] = useState<LearningPath | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [askOpen, setAskOpen] = useState(false);
  const [askScope, setAskScope] = useState<ChatScope>('repository');
  const [askContext, setAskContext] = useState<string | null>(null);
  const [askPrompt, setAskPrompt] = useState<string | null>(null);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setInitialSplash(false);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, []);

  // Enable Lenis smooth scroll on the Landing page
  useLenisScroll(!initialSplash && !activeRepoId);

  // Force .dark on landing stage; respect theme toggle in workspace
  useEffect(() => {
    const root = document.documentElement;
    if (!activeRepoId || theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [activeRepoId, theme]);

  const refreshRepos = useCallback(async () => {
    try {
      const res = await api.listRepos();
      setRepos(res.repos);
    } catch {
      // ignore initial list failure if server is still booting
    }
  }, []);

  useEffect(() => {
    refreshRepos();
  }, [refreshRepos]);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette when inside workspace
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!activeRepoId) return;
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRepoId]);

  const openWorkspace = useCallback(async (repoId: string) => {
    setBootingWorkspace(true);
    try {
      const [sum] = await Promise.all([
        api.getRepoSummary(repoId),
        new Promise((resolve) => window.setTimeout(resolve, 700)),
      ]);
      setSummary(sum);
      setActiveRepoId(repoId);
      setActiveTab('history');
      setSelectedSha(null);
      setReadySummary(null);
      setReadyLearningPath(null);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Failed to load repository summary');
    } finally {
      setBootingWorkspace(false);
    }
  }, []);

  const populateReadyCard = useCallback(async (repoId: string) => {
    try {
      const [sum, lp] = await Promise.all([
        api.getRepoSummary(repoId),
        api.getLearningPath(repoId).catch(() => null),
      ]);
      setReadySummary(sum);
      setReadyLearningPath(lp);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Failed to load repository summary');
    }
  }, []);

  const handleAnalyze = async (source: string, forceRefresh = false) => {
    setIsAnalyzing(true);
    setAnalyzeError(null);
    setProgress(null);
    setReadySummary(null);
    setReadyLearningPath(null);

    try {
      const initial = await api.analyzeRepo(source, { forceRefresh, async: true });
      setProgress(initial);

      if (initial.stage === 'ready') {
        await refreshRepos();
        await populateReadyCard(initial.repoId);
        setIsAnalyzing(false);
        return;
      }

      if (initial.stage === 'error') {
        setAnalyzeError(initial.error ?? initial.message);
        setIsAnalyzing(false);
        return;
      }

      const poll = async () => {
        try {
          const st = await api.getRepoStatus(initial.repoId);
          setProgress(st);

          if (st.stage === 'ready') {
            await refreshRepos();
            await populateReadyCard(initial.repoId);
            setIsAnalyzing(false);
            return;
          }
          if (st.stage === 'error') {
            setAnalyzeError(st.error ?? st.message);
            setIsAnalyzing(false);
            return;
          }
          window.setTimeout(poll, 700);
        } catch (err) {
          setAnalyzeError(err instanceof Error ? err.message : 'Lost connection while polling');
          setIsAnalyzing(false);
        }
      };

      window.setTimeout(poll, 550);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'Failed to start analysis');
      setIsAnalyzing(false);
    }
  };

  const openAskWithScope = (scope: ChatScope, context: string | null, prompt?: string) => {
    setAskScope(scope);
    setAskContext(context);
    if (prompt) setAskPrompt(prompt);
    setAskOpen(true);
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {initialSplash ? (
          <motion.div
            key="screen-initial-splash"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 0.985 }}
            transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
            role="status"
            aria-label="Loading Git History Explorer"
            className="flex min-h-screen flex-col items-center justify-center bg-[#0b0b0a] px-6 text-[#e9e4da]"
          >
            <div className="relative flex flex-col items-center">
              <div className="relative flex items-center justify-center">
                <motion.div
                  animate={{ scale: [1, 1.18, 1], opacity: [0.18, 0.36, 0.18] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute h-32 w-32 rounded-full bg-[#22c55e] blur-3xl"
                />
                <Logo size={96} animated thick className="relative text-[#e9e4da]" />
              </div>

              <div className="mt-10 h-1.5 w-60 overflow-hidden rounded-full bg-white/10 sm:w-72">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#22c55e] to-[#10b981] shadow-[0_0_16px_rgba(34,197,94,0.55)]"
                  initial={{ width: '0%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: 4.9, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>
            </div>
          </motion.div>
        ) : bootingWorkspace ? (
          <motion.div
            key="screen-loader"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
          >
            <Loader label="Preparing repository workspace…" />
          </motion.div>
        ) : !activeRepoId || !summary ? (
          <motion.div
            key="screen-landing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
          >
            <Landing
              repos={repos}
              progress={progress}
              isAnalyzing={isAnalyzing}
              analyzeError={analyzeError}
              readySummary={readySummary}
              readyLearningPath={readyLearningPath}
              onAnalyze={handleAnalyze}
              onOpenWorkspace={openWorkspace}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="screen-workspace"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
            className="min-h-screen bg-[var(--bg)] text-[var(--ink)]"
          >
            <TopBar
              summary={summary}
              activeTab={activeTab}
              theme={theme}
              onTabChange={setActiveTab}
              onBackToLanding={() => {
                setActiveRepoId(null);
                setSummary(null);
                setAskOpen(false);
              }}
              onOpenPalette={() => setPaletteOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              onOpenAsk={() => openAskWithScope('repository', null)}
            />

            <main className="overflow-hidden">
              <AnimatePresence mode="wait">
                {activeTab === 'history' && (
                  <motion.div
                    key="tab-history"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                  >
                    <History
                      repoId={activeRepoId}
                      summary={summary}
                      selectedSha={selectedSha}
                      onSelectSha={setSelectedSha}
                      onOpenRangeSummary={() => setRangeOpen(true)}
                      onAskAboutCommit={(sha, subject) =>
                        openAskWithScope(
                          'commit',
                          sha.slice(0, 7),
                          `Explain commit ${sha.slice(0, 7)} ("${subject}") and why it changed those files.`,
                        )
                      }
                    />
                  </motion.div>
                )}

                {activeTab === 'modules' && (
                  <motion.div
                    key="tab-modules"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                  >
                    <Modules
                      repoId={activeRepoId}
                      onAskAboutModule={(modulePath) =>
                        openAskWithScope(
                          'module',
                          modulePath,
                          `What is the role of ${modulePath} and what breaks if it changes?`,
                        )
                      }
                    />
                  </motion.div>
                )}

                {activeTab === 'insights' && (
                  <motion.div
                    key="tab-insights"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                  >
                    <Insights
                      repoId={activeRepoId}
                      onAskAboutFile={(filePath) =>
                        openAskWithScope(
                          'module',
                          filePath,
                          `Summarize the history and hotspot churn of ${filePath}.`,
                        )
                      }
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </main>

            <ChatDock
              repoId={activeRepoId}
              open={askOpen}
              onOpenChange={setAskOpen}
              scope={askScope}
              onScopeChange={setAskScope}
              scopeContext={askContext}
              initialPrompt={askPrompt}
              onConsumeInitialPrompt={() => setAskPrompt(null)}
              onSelectCommit={(sha) => {
                setActiveTab('history');
                setSelectedSha(sha);
              }}
            />

            <CommandPalette
              repoId={activeRepoId}
              open={paletteOpen}
              onClose={() => setPaletteOpen(false)}
              onSelectCommit={(sha) => {
                setActiveTab('history');
                setSelectedSha(sha);
              }}
            />

            <RangeSummary
              repoId={activeRepoId}
              summary={summary}
              open={rangeOpen}
              onClose={() => setRangeOpen(false)}
              onSelectCommit={(sha) => {
                setActiveTab('history');
                setSelectedSha(sha);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </MotionConfig>
  );
}

export default App;
