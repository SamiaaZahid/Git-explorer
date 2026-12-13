import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AnalysisProgress,
  AuthorCanonical,
  ChatRequest,
  ChatResponse,
  CoChangeReport,
  CommitDetail,
  CommitDiffResponse,
  CommitGraphLayout,
  CommitNode,
  DependencyGraph,
  HotspotReport,
  LearningPath,
  MissingFilesReport,
  RangeSummaryRequest,
  RangeSummaryResponse,
  RepoListItem,
  RepoSummary,
  SearchResponse,
} from '@git-explorer/shared';
import {
  canonicalizeAuthors,
  tryResolveGitHubCommitAuthors,
} from '../analysis/authorNormalizer.js';
import { buildDependencyGraph } from '../analysis/dependencyGraph.js';
import { computeCommitGraphLayout } from '../analysis/graphLayout.js';
import {
  buildDeterministicRangeSummary,
  computeCoChanges,
  computeHotspots,
  computeLearningPath,
  computeMissingFiles,
} from '../analysis/insights.js';
import type { SettingsStore } from '../config/env.js';
import {
  answerQuestionWithGrounding,
  defaultOpenAiCompatibleCompletion,
  type LlmCompletionFn,
  type QaContext,
} from '../llm/qaService.js';
import { RepoSearchIndex } from '../search/searchEngine.js';
import {
  cloneOrFetchRepo,
  getCommitDiff,
  getHeadAndRefs,
  getRangeCommitShas,
  getRemoteOriginUrl,
  getTotalCommitCount,
  isValidGitRepo,
  listTrackedFilesAtHead,
  resolveRefSha,
  streamFullGitLog,
} from './gitRunner.js';

export interface AnalyzedRepoState {
  summary: RepoSummary;
  commits: CommitNode[];
  commitBySha: Map<string, CommitNode>;
  authors: AuthorCanonical[];
  authorById: Map<string, AuthorCanonical>;
  graphLayout: CommitGraphLayout;
  dependencyGraph: DependencyGraph;
  hotspots: HotspotReport;
  coChanges: CoChangeReport;
  missingFiles: MissingFilesReport;
  learningPath: LearningPath;
  headFilesSet: Set<string>;
  allKnownFilesSet: Set<string>;
  searchIndex: RepoSearchIndex;
  diffCache: Map<string, CommitDiffResponse>;
}

export function isRemoteGitUrl(source: string): boolean {
  const s = source.trim();
  return (
    s.startsWith('http://') ||
    s.startsWith('https://') ||
    s.startsWith('ssh://') ||
    s.startsWith('git://') ||
    /^[\w.-]+@[\w.-]+:/.test(s)
  );
}

export function makeRepoId(source: string): string {
  const normalized = source.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  const baseName =
    normalized
      .split('/')
      .filter(Boolean)
      .pop()
      ?.replace(/\.git$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .toLowerCase() || 'repo';
  const hash = crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 8);
  return `${baseName}-${hash}`;
}

export function extractRepoDisplayName(source: string): string {
  const cleaned = source.trim().replace(/\\/g, '/').replace(/\/+$/, '').replace(/\.git$/i, '');
  return cleaned.split('/').filter(Boolean).pop() || cleaned;
}

export class RepoManager {
  private readonly repoCacheDir: string;
  private readonly settingsStore: SettingsStore;
  private readonly progressMap = new Map<string, AnalysisProgress>();
  private readonly repos = new Map<string, AnalyzedRepoState>();
  private readonly inFlight = new Map<string, Promise<AnalyzedRepoState>>();
  private readonly completionFn: LlmCompletionFn;

  constructor(
    repoCacheDir: string,
    settingsStore: SettingsStore,
    completionFn: LlmCompletionFn = defaultOpenAiCompatibleCompletion,
  ) {
    this.repoCacheDir = path.resolve(repoCacheDir);
    this.settingsStore = settingsStore;
    this.completionFn = completionFn;
  }

  getCacheDir(): string {
    return this.repoCacheDir;
  }

  listRepos(): RepoListItem[] {
    const items: RepoListItem[] = [];
    const seen = new Set<string>();

    for (const [repoId, state] of this.repos.entries()) {
      seen.add(repoId);
      const progress = this.progressMap.get(repoId);
      items.push({
        repoId,
        name: state.summary.name,
        source: state.summary.source,
        stage: progress?.stage ?? 'ready',
        totalCommits: state.summary.totalCommits,
        analyzedAt: state.summary.analyzedAt,
      });
    }

    for (const [repoId, progress] of this.progressMap.entries()) {
      if (seen.has(repoId)) continue;
      items.push({
        repoId,
        name: extractRepoDisplayName(progress.source),
        source: progress.source,
        stage: progress.stage,
        totalCommits: progress.processedCommits,
      });
    }

    return items;
  }

  getProgress(repoId: string): AnalysisProgress | undefined {
    return this.progressMap.get(repoId);
  }

  getRepo(repoId: string): AnalyzedRepoState | undefined {
    return this.repos.get(repoId);
  }

  private setProgress(
    repoId: string,
    source: string,
    patch: Partial<AnalysisProgress> & { stage: AnalysisProgress['stage']; message: string },
  ) {
    const prev = this.progressMap.get(repoId);
    const now = new Date().toISOString();
    this.progressMap.set(repoId, {
      repoId,
      source,
      processedCommits: prev?.processedCommits ?? 0,
      totalCommitsEstimate: prev?.totalCommitsEstimate,
      startedAt: prev?.startedAt ?? now,
      updatedAt: now,
      ...patch,
    });
  }

  async analyzeRepository(source: string, forceRefresh = false): Promise<AnalysisProgress> {
    const trimmed = source.trim();
    const repoId = makeRepoId(trimmed);

    if (!forceRefresh && this.repos.has(repoId)) {
      const existing = this.progressMap.get(repoId);
      if (existing?.stage === 'ready') {
        return existing;
      }
    }

    const existingFlight = this.inFlight.get(repoId);
    if (existingFlight) {
      await existingFlight;
      return this.progressMap.get(repoId)!;
    }

    const promise = this.runAnalysisPipeline(repoId, trimmed)
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.setProgress(repoId, trimmed, {
          stage: 'error',
          message: `Analysis failed: ${msg}`,
          error: msg,
        });
        throw err;
      })
      .finally(() => {
        this.inFlight.delete(repoId);
      });

    this.inFlight.set(repoId, promise);
    await promise;
    return this.progressMap.get(repoId)!;
  }

  startAnalysisBackground(source: string, forceRefresh = false): AnalysisProgress {
    const trimmed = source.trim();
    const repoId = makeRepoId(trimmed);

    if (!forceRefresh && this.repos.has(repoId)) {
      const existing = this.progressMap.get(repoId);
      if (existing?.stage === 'ready') {
        return existing;
      }
    }

    if (!this.inFlight.has(repoId)) {
      this.setProgress(repoId, trimmed, {
        stage: 'queued',
        message: 'Repository analysis queued',
        processedCommits: 0,
      });

      const promise = this.runAnalysisPipeline(repoId, trimmed)
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          this.setProgress(repoId, trimmed, {
            stage: 'error',
            message: `Analysis failed: ${msg}`,
            error: msg,
          });
        })
        .finally(() => {
          this.inFlight.delete(repoId);
        });

      this.inFlight.set(repoId, promise as Promise<AnalyzedRepoState>);
    }

    return this.progressMap.get(repoId)!;
  }

  private async runAnalysisPipeline(repoId: string, source: string): Promise<AnalyzedRepoState> {
    this.setProgress(repoId, source, {
      stage: 'queued',
      message: 'Preparing repository...',
      processedCommits: 0,
    });

    let localPath: string;
    if (isRemoteGitUrl(source)) {
      await fs.mkdir(this.repoCacheDir, { recursive: true });
      localPath = path.join(this.repoCacheDir, repoId);
      const alreadyExists = await isValidGitRepo(localPath);
      this.setProgress(repoId, source, {
        stage: alreadyExists ? 'fetching' : 'cloning',
        message: alreadyExists
          ? `Fetching latest commits into ${localPath}`
          : `Cloning ${source} into ${localPath}`,
      });
      await cloneOrFetchRepo(source, localPath);
    } else {
      localPath = path.resolve(source);
      const valid = await isValidGitRepo(localPath);
      if (!valid) {
        throw new Error(`Not a valid git repository: ${localPath}`);
      }
    }

    const totalEstimate = await getTotalCommitCount(localPath);
    this.setProgress(repoId, source, {
      stage: 'parsing-history',
      message: `Streaming full commit history (${totalEstimate} commits)...`,
      totalCommitsEstimate: totalEstimate,
      processedCommits: 0,
    });

    const [refsInfo, rawCommits, headFiles, remoteOrigin] = await Promise.all([
      getHeadAndRefs(localPath),
      streamFullGitLog(localPath, (count) => {
        this.setProgress(repoId, source, {
          stage: 'parsing-history',
          message: `Parsed ${count}${totalEstimate ? ` / ${totalEstimate}` : ''} commits`,
          processedCommits: count,
          totalCommitsEstimate: totalEstimate,
        });
      }),
      listTrackedFilesAtHead(localPath),
      getRemoteOriginUrl(localPath),
    ]);

    const githubLookup = await tryResolveGitHubCommitAuthors(
      remoteOrigin ?? (isRemoteGitUrl(source) ? source : null),
      rawCommits.slice(0, 30).map((c) => c.sha),
    );

    const { authors, commitAuthorIds } = canonicalizeAuthors(rawCommits, githubLookup);
    const authorById = new Map(authors.map((a) => [a.id, a]));

    const commits: CommitNode[] = rawCommits.map((raw) => ({
      sha: raw.sha,
      shortSha: raw.shortSha,
      parents: raw.parents,
      authorId: commitAuthorIds.get(raw.sha) ?? raw.authorEmail,
      authorName: raw.authorName,
      authorEmail: raw.authorEmail,
      committerName: raw.committerName,
      committerEmail: raw.committerEmail,
      authoredAt: raw.authoredAt,
      committedAt: raw.committedAt,
      subject: raw.subject,
      body: raw.body,
      refs: raw.refs,
      additions: raw.additions,
      deletions: raw.deletions,
      filesChangedCount: raw.files.length,
      files: raw.files,
      isMerge: raw.parents.length > 1,
    }));

    const commitBySha = new Map(commits.map((c) => [c.sha, c]));

    this.setProgress(repoId, source, {
      stage: 'computing-graph',
      message: 'Computing DAG commit graph, hotspots, co-changes, and missing files...',
      processedCommits: commits.length,
    });

    const headFilesSet = new Set(headFiles);
    const allKnownFilesSet = new Set<string>(headFiles);
    const fileCommitCounts = new Map<string, number>();

    for (const c of commits) {
      for (const f of c.files) {
        allKnownFilesSet.add(f.path);
        if (f.previousPath) allKnownFilesSet.add(f.previousPath);
        fileCommitCounts.set(f.path, (fileCommitCounts.get(f.path) ?? 0) + 1);
      }
    }

    const graphLayout = computeCommitGraphLayout(commits);
    const hotspots = computeHotspots(repoId, commits, headFilesSet);
    const coChanges = computeCoChanges(repoId, commits);
    const missingFiles = computeMissingFiles(repoId, commits, headFilesSet);

    this.setProgress(repoId, source, {
      stage: 'building-dependencies',
      message: 'Analyzing static import and dependency graph...',
      processedCommits: commits.length,
    });

    const dependencyGraph = await buildDependencyGraph(
      repoId,
      localPath,
      headFiles,
      fileCommitCounts,
    );

    const learningPath = computeLearningPath(repoId, headFiles, hotspots, dependencyGraph);

    this.setProgress(repoId, source, {
      stage: 'indexing-search',
      message: 'Indexing full commit history in MiniSearch...',
      processedCommits: commits.length,
    });

    const searchIndex = new RepoSearchIndex(commits);

    const chronologicalLast = commits[0]?.authoredAt;
    const chronologicalFirst = commits[commits.length - 1]?.authoredAt;

    const summary: RepoSummary = {
      repoId,
      name: extractRepoDisplayName(source),
      source,
      localPath,
      defaultBranch: refsInfo.defaultBranch,
      headSha: refsInfo.headSha,
      totalCommits: commits.length,
      totalAuthors: authors.length,
      totalFilesAtHead: headFiles.length,
      totalMissingFiles: missingFiles.totalMissing,
      branches: refsInfo.branches,
      tags: refsInfo.tags,
      firstCommitAt: chronologicalFirst,
      lastCommitAt: chronologicalLast,
      analyzedAt: new Date().toISOString(),
    };

    const state: AnalyzedRepoState = {
      summary,
      commits,
      commitBySha,
      authors,
      authorById,
      graphLayout,
      dependencyGraph,
      hotspots,
      coChanges,
      missingFiles,
      learningPath,
      headFilesSet,
      allKnownFilesSet,
      searchIndex,
      diffCache: new Map(),
    };

    this.repos.set(repoId, state);

    this.setProgress(repoId, source, {
      stage: 'ready',
      message: `Ready: analyzed ${commits.length} commits, ${authors.length} authors, ${headFiles.length} tracked files.`,
      processedCommits: commits.length,
      totalCommitsEstimate: commits.length,
      completedAt: new Date().toISOString(),
    });

    return state;
  }

  getCommitDetail(repoId: string, shaOrPrefix: string): CommitDetail | undefined {
    const state = this.repos.get(repoId);
    if (!state) return undefined;
    const clean = shaOrPrefix.trim().toLowerCase();
    const commit =
      state.commitBySha.get(clean) ??
      state.commits.find((c) => c.sha.toLowerCase().startsWith(clean));
    if (!commit) return undefined;
    return {
      ...commit,
      author: state.authorById.get(commit.authorId),
    };
  }

  async getCommitDiffResponse(repoId: string, shaOrPrefix: string): Promise<CommitDiffResponse | undefined> {
    const state = this.repos.get(repoId);
    if (!state) return undefined;
    const commit = this.getCommitDetail(repoId, shaOrPrefix);
    if (!commit) return undefined;

    const cached = state.diffCache.get(commit.sha);
    if (cached) return cached;

    const files = await getCommitDiff(state.summary.localPath, commit.sha);
    const response: CommitDiffResponse = {
      repoId,
      sha: commit.sha,
      files,
    };
    state.diffCache.set(commit.sha, response);
    return response;
  }

  async searchRepo(
    repoId: string,
    query: string,
    pickaxe: boolean,
    limit = 25,
  ): Promise<SearchResponse | undefined> {
    const state = this.repos.get(repoId);
    if (!state) return undefined;
    return state.searchIndex.searchWithPickaxe(
      repoId,
      state.summary.localPath,
      query,
      pickaxe,
      limit,
    );
  }

  async summarizeRange(
    repoId: string,
    req: RangeSummaryRequest,
  ): Promise<RangeSummaryResponse | undefined> {
    const state = this.repos.get(repoId);
    if (!state) return undefined;

    const [fromSha, toSha, rangeShas] = await Promise.all([
      resolveRefSha(state.summary.localPath, req.fromRef),
      resolveRefSha(state.summary.localPath, req.toRef),
      getRangeCommitShas(state.summary.localPath, req.fromRef, req.toRef),
    ]);

    const rangeCommits: CommitNode[] = [];
    for (const sha of rangeShas) {
      const c = state.commitBySha.get(sha);
      if (c) rangeCommits.push(c);
    }

    const base = buildDeterministicRangeSummary(
      repoId,
      req.fromRef,
      req.toRef,
      fromSha ?? undefined,
      toSha ?? undefined,
      rangeCommits,
    );

    const llmSettings = this.settingsStore.getEffectiveLlmSettings();
    if (llmSettings.apiKey.trim() && rangeCommits.length > 0) {
      try {
        const commitsSnippet = rangeCommits
          .slice(0, 30)
          .map((c) => `- ${c.shortSha} (${c.authorName}): ${c.subject}`)
          .join('\n');
        const narrative = await this.completionFn(llmSettings, [
          {
            role: 'system',
            content:
              'Summarize the provided git commit range concisely in 2-4 sentences using ONLY the supplied commit subjects and stats. Cite commit short SHAs.',
          },
          {
            role: 'user',
            content: `Range: ${req.fromRef}..${req.toRef}\nStats: ${base.stats.commitCount} commits, +${base.stats.additions}/-${base.stats.deletions} lines.\nCommits:\n${commitsSnippet}`,
          },
        ]);
        base.narrative = narrative;
        base.usedLlm = true;
      } catch {
        // Keep deterministic narrative on LLM error
      }
    }

    return base;
  }

  async askQuestion(repoId: string, request: ChatRequest): Promise<ChatResponse | undefined> {
    const state = this.repos.get(repoId);
    if (!state) return undefined;

    const ctx: QaContext = {
      repoId,
      repoPath: state.summary.localPath,
      commits: state.commits,
      commitBySha: state.commitBySha,
      headFilesSet: state.headFilesSet,
      allKnownFilesSet: state.allKnownFilesSet,
      missingFiles: state.missingFiles,
      dependencyGraph: state.dependencyGraph,
      searchIndex: state.searchIndex,
    };

    const settings = this.settingsStore.getEffectiveLlmSettings();
    return answerQuestionWithGrounding(ctx, request, settings, this.completionFn);
  }
}
