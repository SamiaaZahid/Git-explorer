import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import readline from 'node:readline';
import type {
  BranchRef,
  CommitFileChange,
  DiffHunk,
  DiffLine,
  FileChangeStatus,
  FileDiff,
  TagRef,
} from '@git-explorer/shared';

const execFileAsync = promisify(execFile);
const GIT_BINARY = process.env.GIT_BINARY?.trim() || 'git';

function formatGitError(err: unknown): Error {
  if (err && typeof err === 'object' && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT') {
    return new Error(
      `Git executable ("${GIT_BINARY}") was not found (ENOENT). Ensure git is installed in the runtime environment or set GIT_BINARY.`,
    );
  }
  return err instanceof Error ? err : new Error(String(err));
}

const REC_MARKER = '@@__GIT_COMMIT_START_9c4e__@@';
const FLD_MARKER = '@@__GIT_FLD_9c4e__@@';
const HDR_END_MARKER = '@@__GIT_HDR_END_9c4e__@@';

export interface RawCommitRecord {
  sha: string;
  shortSha: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  committerName: string;
  committerEmail: string;
  authoredAt: string;
  committedAt: string;
  refs: string[];
  subject: string;
  body: string;
  files: CommitFileChange[];
  additions: number;
  deletions: number;
}

export async function runGit(
  cwd: string,
  args: string[],
  maxBuffer = 32 * 1024 * 1024,
): Promise<{ stdout: string; stderr: string }> {
  try {
    const result = await execFileAsync(GIT_BINARY, ['-c', 'core.quotepath=false', ...args], {
      cwd,
      maxBuffer,
      windowsHide: true,
    });
    return {
      stdout: result.stdout,
      stderr: result.stderr,
    };
  } catch (err) {
    throw formatGitError(err);
  }
}

export async function isValidGitRepo(dirPath: string): Promise<boolean> {
  try {
    const { stdout } = await runGit(dirPath, ['rev-parse', '--is-inside-work-tree']);
    if (stdout.trim() === 'true') return true;
    const bare = await runGit(dirPath, ['rev-parse', '--is-bare-repository']);
    return bare.stdout.trim() === 'true';
  } catch {
    return false;
  }
}

export async function cloneOrFetchRepo(source: string, targetDir: string): Promise<'cloned' | 'fetched'> {
  const exists = await isValidGitRepo(targetDir);
  if (exists) {
    await runGit(targetDir, ['fetch', '--all', '--tags', '--prune']);
    return 'fetched';
  }

  try {
    await execFileAsync(GIT_BINARY, ['clone', '--no-single-branch', source, targetDir], {
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    });
  } catch (err) {
    throw formatGitError(err);
  }
  return 'cloned';
}

export async function getTotalCommitCount(repoPath: string): Promise<number> {
  try {
    const { stdout } = await runGit(repoPath, ['rev-list', '--all', '--count']);
    return Number.parseInt(stdout.trim(), 10) || 0;
  } catch {
    return 0;
  }
}

export async function getHeadAndRefs(repoPath: string): Promise<{
  headSha: string;
  defaultBranch: string;
  branches: BranchRef[];
  tags: TagRef[];
}> {
  let headSha = '';
  let defaultBranch = 'HEAD';
  try {
    const res = await runGit(repoPath, ['rev-parse', 'HEAD']);
    headSha = res.stdout.trim();
  } catch {
    headSha = '';
  }

  try {
    const sym = await runGit(repoPath, ['symbolic-ref', '--short', 'HEAD']);
    if (sym.stdout.trim()) defaultBranch = sym.stdout.trim();
  } catch {
    // detached HEAD
  }

  const branches: BranchRef[] = [];
  const tags: TagRef[] = [];

  try {
    const { stdout } = await runGit(repoPath, [
      'for-each-ref',
      '--format=%(refname)%09%(objectname)',
      'refs/heads',
      'refs/remotes',
      'refs/tags',
    ]);
    for (const line of stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [refname, sha] = line.split('\t');
      if (!refname || !sha) continue;
      if (refname.startsWith('refs/heads/')) {
        const name = refname.slice('refs/heads/'.length);
        branches.push({
          name,
          sha,
          isRemote: false,
          isHead: name === defaultBranch,
        });
      } else if (refname.startsWith('refs/remotes/')) {
        const name = refname.slice('refs/remotes/'.length);
        if (name.endsWith('/HEAD')) continue;
        branches.push({
          name,
          sha,
          isRemote: true,
          isHead: false,
        });
      } else if (refname.startsWith('refs/tags/')) {
        tags.push({
          name: refname.slice('refs/tags/'.length),
          sha,
        });
      }
    }
  } catch {
    // ignore empty refs
  }

  return { headSha, defaultBranch, branches, tags };
}

interface ParsedRawEntry {
  status: FileChangeStatus;
  path: string;
  previousPath?: string;
}

interface ParsedNumstatEntry {
  additions: number;
  deletions: number;
  isBinary: boolean;
  path: string;
}

function normalizeStatus(code: string): FileChangeStatus {
  const first = code.charAt(0).toUpperCase();
  if (
    first === 'A' ||
    first === 'M' ||
    first === 'D' ||
    first === 'R' ||
    first === 'C' ||
    first === 'T' ||
    first === 'U'
  ) {
    return first;
  }
  return 'X';
}

function parseRawLine(line: string): ParsedRawEntry | null {
  // Format: :100644 100644 abcdef... 123456... M\tpath
  // or for rename/copy: :100644 100644 abcdef... 123456... R100\told\tnew
  const tabIdx = line.indexOf('\t');
  if (tabIdx === -1) return null;
  const meta = line.slice(0, tabIdx);
  const rest = line.slice(tabIdx + 1);
  const parts = meta.split(' ');
  const statusToken = parts[parts.length - 1] ?? 'M';
  const status = normalizeStatus(statusToken);

  if ((status === 'R' || status === 'C') && rest.includes('\t')) {
    const [oldPath, newPath] = rest.split('\t');
    if (newPath) {
      return {
        status,
        path: newPath,
        previousPath: oldPath,
      };
    }
  }

  return {
    status,
    path: rest,
  };
}

function parseNumstatLine(line: string): ParsedNumstatEntry | null {
  const match = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
  if (!match) return null;
  const addStr = match[1] ?? '0';
  const delStr = match[2] ?? '0';
  const filePath = match[3] ?? '';
  const isBinary = addStr === '-' || delStr === '-';
  return {
    additions: isBinary ? 0 : Number.parseInt(addStr, 10) || 0,
    deletions: isBinary ? 0 : Number.parseInt(delStr, 10) || 0,
    isBinary,
    path: filePath,
  };
}

function combineRawAndNumstat(
  rawEntries: ParsedRawEntry[],
  numstatEntries: ParsedNumstatEntry[],
): CommitFileChange[] {
  if (rawEntries.length === 0 && numstatEntries.length === 0) {
    return [];
  }

  if (rawEntries.length === numstatEntries.length) {
    return rawEntries.map((raw, i) => {
      const num = numstatEntries[i];
      return {
        path: raw.path,
        previousPath: raw.previousPath,
        status: raw.status,
        additions: num?.additions ?? 0,
        deletions: num?.deletions ?? 0,
        isBinary: num?.isBinary ?? false,
      };
    });
  }

  if (rawEntries.length > 0) {
    const numMap = new Map<string, ParsedNumstatEntry>();
    for (const num of numstatEntries) {
      numMap.set(num.path, num);
    }
    return rawEntries.map((raw) => {
      const num = numMap.get(raw.path);
      return {
        path: raw.path,
        previousPath: raw.previousPath,
        status: raw.status,
        additions: num?.additions ?? 0,
        deletions: num?.deletions ?? 0,
        isBinary: num?.isBinary ?? false,
      };
    });
  }

  return numstatEntries.map((num) => ({
    path: num.path,
    status: 'M' as FileChangeStatus,
    additions: num.additions,
    deletions: num.deletions,
    isBinary: num.isBinary,
  }));
}

export async function streamFullGitLog(
  repoPath: string,
  onProgress?: (processedCommits: number) => void,
): Promise<RawCommitRecord[]> {
  const totalCount = await getTotalCommitCount(repoPath);
  if (totalCount === 0) {
    return [];
  }

  const format = [
    REC_MARKER,
    [
      '%H',
      '%h',
      '%P',
      '%an',
      '%ae',
      '%cn',
      '%ce',
      '%aI',
      '%cI',
      '%D',
      '%s',
    ].join(FLD_MARKER),
    '%b',
    HDR_END_MARKER,
  ].join('%n');

  const child = spawn(
    GIT_BINARY,
    [
      '-c',
      'core.quotepath=false',
      'log',
      '--all',
      '--topo-order',
      '--date-order',
      '--numstat',
      '--raw',
      '-M',
      '--no-abbrev',
      '--decorate=short',
      `--format=${format}`,
    ],
    {
      cwd: repoPath,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  let spawnError: Error | null = null;
  child.on('error', (err) => {
    spawnError = formatGitError(err);
  });

  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk;
  });

  const commits: RawCommitRecord[] = [];
  const seenShas = new Set<string>();

  type BuilderState = {
    headerMetaLine: string | null;
    bodyLines: string[];
    inBody: boolean;
    rawEntries: ParsedRawEntry[];
    numstatEntries: ParsedNumstatEntry[];
  };

  let current: BuilderState | null = null;

  const finalizeCurrent = () => {
    if (!current || !current.headerMetaLine) return;
    const fields = current.headerMetaLine.split(FLD_MARKER);
    const sha = fields[0]?.trim() ?? '';
    if (!sha || seenShas.has(sha)) {
      current = null;
      return;
    }
    seenShas.add(sha);

    const shortSha = fields[1]?.trim() || sha.slice(0, 7);
    const parentsRaw = fields[2]?.trim() || '';
    const parents = parentsRaw ? parentsRaw.split(/\s+/).filter(Boolean) : [];
    const authorName = fields[3] ?? 'Unknown';
    const authorEmail = fields[4] ?? '';
    const committerName = fields[5] ?? authorName;
    const committerEmail = fields[6] ?? authorEmail;
    const authoredAt = fields[7] ?? '';
    const committedAt = fields[8] ?? authoredAt;
    const refsRaw = fields[9]?.trim() ?? '';
    const refs = refsRaw
      ? refsRaw
          .split(',')
          .map((r) => r.trim())
          .filter(Boolean)
      : [];
    const subject = fields[10] ?? '';
    const body = current.bodyLines.join('\n').trim();

    const files = combineRawAndNumstat(current.rawEntries, current.numstatEntries);
    let additions = 0;
    let deletions = 0;
    for (const f of files) {
      additions += f.additions;
      deletions += f.deletions;
    }

    commits.push({
      sha,
      shortSha,
      parents,
      authorName,
      authorEmail,
      committerName,
      committerEmail,
      authoredAt,
      committedAt,
      refs,
      subject,
      body,
      files,
      additions,
      deletions,
    });

    if (onProgress && commits.length % 100 === 0) {
      onProgress(commits.length);
    }
    current = null;
  };

  const rl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (line === REC_MARKER) {
      finalizeCurrent();
      current = {
        headerMetaLine: null,
        bodyLines: [],
        inBody: true,
        rawEntries: [],
        numstatEntries: [],
      };
      continue;
    }

    if (!current) continue;

    if (current.headerMetaLine === null) {
      current.headerMetaLine = line;
      continue;
    }

    if (current.inBody) {
      if (line === HDR_END_MARKER) {
        current.inBody = false;
      } else {
        current.bodyLines.push(line);
      }
      continue;
    }

    if (!line) continue;

    if (line.startsWith(':')) {
      const parsedRaw = parseRawLine(line);
      if (parsedRaw) current.rawEntries.push(parsedRaw);
    } else {
      const parsedNum = parseNumstatLine(line);
      if (parsedNum) current.numstatEntries.push(parsedNum);
    }
  }

  finalizeCurrent();

  await new Promise<void>((resolve, reject) => {
    if (spawnError) {
      reject(spawnError);
      return;
    }
    child.on('error', (err) => reject(formatGitError(err)));
    child.on('close', (code) => {
      if (spawnError) {
        reject(spawnError);
      } else if (code === 0) {
        resolve();
      } else {
        reject(new Error(`git log exited with code ${code}: ${stderr.trim()}`));
      }
    });
  });

  if (onProgress) {
    onProgress(commits.length);
  }

  return commits;
}

export async function getCommitDiff(repoPath: string, sha: string): Promise<FileDiff[]> {
  const { stdout } = await runGit(repoPath, [
    'show',
    '--format=',
    '--patch',
    '--find-renames',
    '--no-color',
    sha,
  ]);

  return parseUnifiedDiff(stdout);
}

export function parseUnifiedDiff(patchText: string): FileDiff[] {
  const lines = patchText.split(/\r?\n/);
  const files: FileDiff[] = [];
  let current: FileDiff | null = null;
  let currentHunk: DiffHunk | null = null;
  let oldLine = 0;
  let newLine = 0;
  let rawPatchLines: string[] = [];

  const flushHunk = () => {
    if (current && currentHunk) {
      current.hunks.push(currentHunk);
      currentHunk = null;
    }
  };

  const flushFile = () => {
    flushHunk();
    if (current) {
      current.rawPatch = rawPatchLines.join('\n');
      files.push(current);
      current = null;
      rawPatchLines = [];
    }
  };

  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      flushFile();
      const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      const aPath = match?.[1] ?? '';
      const bPath = match?.[2] ?? aPath;
      current = {
        path: bPath,
        previousPath: aPath !== bPath ? aPath : undefined,
        status: 'M',
        isBinary: false,
        additions: 0,
        deletions: 0,
        hunks: [],
      };
      rawPatchLines.push(line);
      continue;
    }

    if (!current) continue;
    rawPatchLines.push(line);

    if (line.startsWith('new file mode ')) {
      current.status = 'A';
      continue;
    }
    if (line.startsWith('deleted file mode ')) {
      current.status = 'D';
      continue;
    }
    if (line.startsWith('rename from ')) {
      current.status = 'R';
      current.previousPath = line.slice('rename from '.length);
      continue;
    }
    if (line.startsWith('rename to ')) {
      current.status = 'R';
      current.path = line.slice('rename to '.length);
      continue;
    }
    if (line.startsWith('Binary files ') || line === 'GIT binary patch') {
      current.isBinary = true;
      continue;
    }

    if (line.startsWith('@@ ')) {
      flushHunk();
      const hunkMatch = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
      const oldStart = Number.parseInt(hunkMatch?.[1] ?? '0', 10);
      const oldLines = Number.parseInt(hunkMatch?.[2] ?? '1', 10);
      const newStart = Number.parseInt(hunkMatch?.[3] ?? '0', 10);
      const newLines = Number.parseInt(hunkMatch?.[4] ?? '1', 10);
      oldLine = oldStart;
      newLine = newStart;
      currentHunk = {
        header: line,
        oldStart,
        oldLines,
        newStart,
        newLines,
        lines: [
          {
            type: 'header',
            content: line,
          },
        ],
      };
      continue;
    }

    if (currentHunk) {
      let diffLine: DiffLine;
      if (line.startsWith('+')) {
        current.additions += 1;
        diffLine = {
          type: 'add',
          content: line.slice(1),
          newLineNumber: newLine,
        };
        newLine += 1;
      } else if (line.startsWith('-')) {
        current.deletions += 1;
        diffLine = {
          type: 'delete',
          content: line.slice(1),
          oldLineNumber: oldLine,
        };
        oldLine += 1;
      } else if (line.startsWith('\\')) {
        diffLine = {
          type: 'context',
          content: line,
        };
      } else {
        diffLine = {
          type: 'context',
          content: line.startsWith(' ') ? line.slice(1) : line,
          oldLineNumber: oldLine,
          newLineNumber: newLine,
        };
        oldLine += 1;
        newLine += 1;
      }
      currentHunk.lines.push(diffLine);
    }
  }

  flushFile();
  return files;
}

export async function runPickaxeSearch(
  repoPath: string,
  term: string,
  limit = 25,
): Promise<Array<{ sha: string; files: string[] }>> {
  const trimmed = term.trim();
  if (!trimmed) return [];

  try {
    const { stdout } = await runGit(repoPath, [
      'log',
      '--all',
      '-S',
      trimmed,
      `--max-count=${limit}`,
      '--name-only',
      '--format=@@PICK@@%H',
    ]);

    const results: Array<{ sha: string; files: string[] }> = [];
    let currentSha = '';
    let currentFiles: string[] = [];

    for (const line of stdout.split(/\r?\n/)) {
      if (line.startsWith('@@PICK@@')) {
        if (currentSha) {
          results.push({ sha: currentSha, files: currentFiles });
        }
        currentSha = line.slice('@@PICK@@'.length).trim();
        currentFiles = [];
      } else if (line.trim() && currentSha) {
        currentFiles.push(line.trim());
      }
    }
    if (currentSha) {
      results.push({ sha: currentSha, files: currentFiles });
    }
    return results;
  } catch {
    return [];
  }
}

export async function listTrackedFilesAtHead(repoPath: string): Promise<string[]> {
  try {
    const { stdout } = await runGit(repoPath, ['ls-tree', '-r', '--name-only', 'HEAD']);
    return stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function readFileAtRef(
  repoPath: string,
  ref: string,
  filePath: string,
): Promise<string | null> {
  try {
    const { stdout } = await runGit(repoPath, ['show', `${ref}:${filePath}`]);
    return stdout;
  } catch {
    return null;
  }
}

export async function resolveRefSha(repoPath: string, ref: string): Promise<string | null> {
  try {
    const { stdout } = await runGit(repoPath, ['rev-parse', '--verify', ref]);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export async function getRangeCommitShas(
  repoPath: string,
  fromRef: string,
  toRef: string,
): Promise<string[]> {
  const { stdout } = await runGit(repoPath, ['rev-list', '--topo-order', `${fromRef}..${toRef}`]);
  return stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function getRemoteOriginUrl(repoPath: string): Promise<string | null> {
  try {
    const { stdout } = await runGit(repoPath, ['config', '--get', 'remote.origin.url']);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}
