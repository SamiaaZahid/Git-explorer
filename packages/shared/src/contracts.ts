export type FileChangeStatus = 'A' | 'M' | 'D' | 'R' | 'C' | 'T' | 'U' | 'X';

export interface CommitFileChange {
  path: string;
  previousPath?: string;
  status: FileChangeStatus;
  additions: number;
  deletions: number;
  isBinary: boolean;
}

export interface AvatarInfo {
  url: string;
  source: 'github-noreply' | 'github-api' | 'gravatar' | 'initials';
  githubUsername?: string;
}

export interface AuthorCanonical {
  id: string;
  name: string;
  primaryEmail: string;
  aliases: Array<{ name: string; email: string }>;
  avatar: AvatarInfo;
  commitCount: number;
  additions: number;
  deletions: number;
  firstCommitAt: string;
  lastCommitAt: string;
}

export interface CommitNode {
  sha: string;
  shortSha: string;
  parents: string[];
  authorId: string;
  authorName: string;
  authorEmail: string;
  committerName: string;
  committerEmail: string;
  authoredAt: string;
  committedAt: string;
  subject: string;
  body: string;
  refs: string[];
  additions: number;
  deletions: number;
  filesChangedCount: number;
  files: CommitFileChange[];
  isMerge: boolean;
}

export interface CommitDetail extends CommitNode {
  author?: AuthorCanonical;
}

export interface BranchRef {
  name: string;
  sha: string;
  isRemote: boolean;
  isHead: boolean;
}

export interface TagRef {
  name: string;
  sha: string;
}

export interface GraphLane {
  sha: string;
  row: number;
  lane: number;
  colorIndex: number;
}

export interface GraphEdge {
  fromSha: string;
  toSha: string;
  fromRow: number;
  toRow: number;
  fromLane: number;
  toLane: number;
  colorIndex: number;
  isMergeEdge: boolean;
}

export interface CommitGraphLayout {
  totalCommits: number;
  maxLanes: number;
  lanes: GraphLane[];
  edges: GraphEdge[];
}

export type DiffLineType = 'context' | 'add' | 'delete' | 'header';

export interface DiffLine {
  type: DiffLineType;
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface DiffHunk {
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface FileDiff {
  path: string;
  previousPath?: string;
  status: FileChangeStatus;
  isBinary: boolean;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
  rawPatch?: string;
}

export interface CommitDiffResponse {
  repoId: string;
  sha: string;
  files: FileDiff[];
}

export type DependencyLanguage = 'typescript' | 'javascript' | 'python' | 'java' | 'other';

export interface DependencyNode {
  id: string;
  path: string;
  language: DependencyLanguage;
  inDegree: number;
  outDegree: number;
  existsAtHead: boolean;
  commitCount: number;
}

export interface DependencyEdge {
  source: string;
  target: string;
  specifier: string;
  kind: 'import' | 'require' | 'dynamic-import' | 're-export' | 'python-import' | 'java-import';
  resolved: boolean;
}

export interface DependencyGraph {
  repoId: string;
  generatedAt: string;
  nodes: DependencyNode[];
  edges: DependencyEdge[];
  unresolvedSpecifiers: Array<{ source: string; specifier: string }>;
  tsconfigAliasesUsed: boolean;
}

export interface FileHotspot {
  path: string;
  commitCount: number;
  additions: number;
  deletions: number;
  churn: number;
  distinctAuthors: number;
  lastModifiedAt: string;
  existsAtHead: boolean;
  score: number;
}

export interface DirectoryHotspot {
  directory: string;
  fileCount: number;
  commitCount: number;
  churn: number;
  score: number;
}

export interface HotspotReport {
  repoId: string;
  files: FileHotspot[];
  directories: DirectoryHotspot[];
}

export interface CoChangePair {
  fileA: string;
  fileB: string;
  coChangeCount: number;
  fileACommits: number;
  fileBCommits: number;
  jaccard: number;
  confidence: number;
  lastCoChangedAt: string;
}

export interface CoChangeReport {
  repoId: string;
  pairs: CoChangePair[];
}

export interface MissingFileRecord {
  path: string;
  status: 'deleted' | 'renamed';
  renamedTo?: string;
  lastSeenSha: string;
  lastSeenAt: string;
  deletedInSha: string;
  deletedAt: string;
  deletedByAuthorId: string;
  deletedByName: string;
  totalCommitsBeforeRemoval: number;
  historyShas: string[];
}

export interface MissingFilesReport {
  repoId: string;
  totalMissing: number;
  files: MissingFileRecord[];
}

export interface LearningPathStep {
  order: number;
  path: string;
  category: 'entry-point' | 'core-hub' | 'high-churn' | 'recent-focus' | 'config';
  title: string;
  reason: string;
  inDegree: number;
  outDegree: number;
  commitCount: number;
  lastModifiedAt?: string;
}

export interface LearningPath {
  repoId: string;
  generatedAt: string;
  steps: LearningPathStep[];
}

export interface RangeSummaryRequest {
  fromRef: string;
  toRef: string;
}

export interface RangeStats {
  commitCount: number;
  mergeCount: number;
  additions: number;
  deletions: number;
  filesTouched: number;
  distinctAuthors: number;
}

export interface RangeSummaryResponse {
  repoId: string;
  fromRef: string;
  toRef: string;
  resolvedFromSha?: string;
  resolvedToSha?: string;
  stats: RangeStats;
  topAuthors: Array<{
    authorId: string;
    name: string;
    commitCount: number;
    additions: number;
    deletions: number;
  }>;
  topFiles: Array<{
    path: string;
    commitCount: number;
    additions: number;
    deletions: number;
  }>;
  commits: Array<{
    sha: string;
    shortSha: string;
    subject: string;
    authorName: string;
    authoredAt: string;
  }>;
  narrative: string;
  usedLlm: boolean;
}

export interface EvidenceSnippet {
  id: string;
  kind: 'commit' | 'file' | 'pickaxe' | 'dependency' | 'missing-file';
  sha?: string;
  shortSha?: string;
  path?: string;
  authorName?: string;
  authoredAt?: string;
  title: string;
  excerpt: string;
  score: number;
}

export interface ChatCitation {
  raw: string;
  kind: 'commit' | 'file' | 'commit-file';
  sha?: string;
  path?: string;
  verified: boolean;
  reason?: string;
}

export interface CitationVerificationResult {
  allValid: boolean;
  verifiedCount: number;
  rejectedCount: number;
  citations: ChatCitation[];
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface ChatRequest {
  question: string;
  history?: ChatMessage[];
  pickaxeTerm?: string;
  maxEvidence?: number;
}

export interface ChatResponse {
  repoId: string;
  question: string;
  answer: string;
  insufficientEvidence: boolean;
  mode: 'llm' | 'deterministic-fallback' | 'refusal';
  verification: CitationVerificationResult;
  evidence: EvidenceSnippet[];
  modelUsed?: string;
}

export interface SearchHit {
  sha: string;
  shortSha: string;
  subject: string;
  authorName: string;
  authoredAt: string;
  matchedFiles: string[];
  score: number;
  source: 'minisearch' | 'pickaxe';
}

export interface SearchResponse {
  repoId: string;
  query: string;
  pickaxe: boolean;
  hits: SearchHit[];
}

export interface LlmSettings {
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface LlmSettingsPublic {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  source: 'env' | 'runtime-override';
}

export interface LlmSettingsUpdateRequest {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}

export interface AnalyzeRepoRequest {
  source: string;
  branch?: string;
  forceRefresh?: boolean;
}

export type AnalysisStage =
  | 'queued'
  | 'cloning'
  | 'fetching'
  | 'parsing-history'
  | 'computing-graph'
  | 'building-dependencies'
  | 'indexing-search'
  | 'ready'
  | 'error';

export interface AnalysisProgress {
  repoId: string;
  source: string;
  stage: AnalysisStage;
  message: string;
  processedCommits: number;
  totalCommitsEstimate?: number;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
  error?: string;
}

export interface RepoSummary {
  repoId: string;
  name: string;
  source: string;
  localPath: string;
  defaultBranch: string;
  headSha: string;
  totalCommits: number;
  totalAuthors: number;
  totalFilesAtHead: number;
  totalMissingFiles: number;
  branches: BranchRef[];
  tags: TagRef[];
  firstCommitAt?: string;
  lastCommitAt?: string;
  analyzedAt: string;
}

export interface RepoListItem {
  repoId: string;
  name: string;
  source: string;
  stage: AnalysisStage;
  totalCommits: number;
  analyzedAt?: string;
}
