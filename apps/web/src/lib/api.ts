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
  LlmSettingsPublic,
  LlmSettingsUpdateRequest,
  MissingFilesReport,
  RangeSummaryRequest,
  RangeSummaryResponse,
  RepoListItem,
  RepoSummary,
  SearchResponse,
} from '@git-explorer/shared';

const DEFAULT_PROD_API_URL = 'https://git-explorerweb-production.up.railway.app';

const rawApiBaseUrl =
  (import.meta.env.VITE_API_URL as string | undefined) ||
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  (typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1'
    ? DEFAULT_PROD_API_URL
    : '');

export const API_BASE_URL = rawApiBaseUrl.trim().replace(/\/+$/, '');

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(buildApiUrl(url), {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      if (data.error) message = data.error;
      else if (data.message) message = data.message;
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const api = {
  listRepos: () => requestJson<{ repos: RepoListItem[] }>('/api/repos'),

  analyzeRepo: (source: string, options?: { forceRefresh?: boolean; async?: boolean }) =>
    requestJson<AnalysisProgress>('/api/repos/analyze', {
      method: 'POST',
      body: JSON.stringify({
        source,
        forceRefresh: options?.forceRefresh ?? false,
        async: options?.async ?? true,
      }),
    }),

  getRepoStatus: (repoId: string) =>
    requestJson<AnalysisProgress>(`/api/repos/${encodeURIComponent(repoId)}/status`),

  getRepoSummary: (repoId: string) =>
    requestJson<RepoSummary>(`/api/repos/${encodeURIComponent(repoId)}/summary`),

  getCommits: (
    repoId: string,
    params?: { offset?: number; limit?: number | 'all'; authorId?: string; q?: string },
  ) => {
    const qs = new URLSearchParams();
    if (params?.offset !== undefined) qs.set('offset', String(params.offset));
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.authorId) qs.set('authorId', params.authorId);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{
      repoId: string;
      total: number;
      offset: number;
      limit: number;
      commits: CommitNode[];
    }>(`/api/repos/${encodeURIComponent(repoId)}/commits${suffix}`);
  },

  getGraph: (repoId: string) =>
    requestJson<CommitGraphLayout>(`/api/repos/${encodeURIComponent(repoId)}/graph`),

  getCommitDetail: (repoId: string, sha: string) =>
    requestJson<CommitDetail>(
      `/api/repos/${encodeURIComponent(repoId)}/commits/${encodeURIComponent(sha)}`,
    ),

  getCommitDiff: (repoId: string, sha: string) =>
    requestJson<CommitDiffResponse>(
      `/api/repos/${encodeURIComponent(repoId)}/commits/${encodeURIComponent(sha)}/diff`,
    ),

  getAuthors: (repoId: string) =>
    requestJson<{ repoId: string; authors: AuthorCanonical[] }>(
      `/api/repos/${encodeURIComponent(repoId)}/authors`,
    ),

  getDependencies: (repoId: string) =>
    requestJson<DependencyGraph>(`/api/repos/${encodeURIComponent(repoId)}/dependencies`),

  getHotspots: (repoId: string) =>
    requestJson<HotspotReport>(`/api/repos/${encodeURIComponent(repoId)}/hotspots`),

  getCoChanges: (repoId: string) =>
    requestJson<CoChangeReport>(`/api/repos/${encodeURIComponent(repoId)}/co-changes`),

  getMissingFiles: (repoId: string) =>
    requestJson<MissingFilesReport>(`/api/repos/${encodeURIComponent(repoId)}/missing-files`),

  getLearningPath: (repoId: string) =>
    requestJson<LearningPath>(`/api/repos/${encodeURIComponent(repoId)}/learning-path`),

  summarizeRange: (repoId: string, payload: RangeSummaryRequest) =>
    requestJson<RangeSummaryResponse>(
      `/api/repos/${encodeURIComponent(repoId)}/range-summary`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  searchRepo: (repoId: string, q: string, pickaxe = false, limit = 25) => {
    const qs = new URLSearchParams({
      q,
      pickaxe: pickaxe ? 'true' : 'false',
      limit: String(limit),
    });
    return requestJson<SearchResponse>(
      `/api/repos/${encodeURIComponent(repoId)}/search?${qs.toString()}`,
    );
  },

  askQuestion: (repoId: string, payload: ChatRequest) =>
    requestJson<ChatResponse>(`/api/repos/${encodeURIComponent(repoId)}/chat`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSettings: () => requestJson<LlmSettingsPublic>('/api/settings'),

  updateSettings: (payload: LlmSettingsUpdateRequest) =>
    requestJson<LlmSettingsPublic>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  resetSettings: () =>
    requestJson<LlmSettingsPublic>('/api/settings/reset', {
      method: 'POST',
    }),
};
