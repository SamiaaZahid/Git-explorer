import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CommitNode } from '@git-explorer/shared';
import { canonicalizeAuthors, parseGitHubNoreplyUsername } from '../src/analysis/authorNormalizer.js';
import { buildDependencyGraph } from '../src/analysis/dependencyGraph.js';
import { computeCommitGraphLayout } from '../src/analysis/graphLayout.js';
import { computeCoChanges, computeHotspots, computeMissingFiles } from '../src/analysis/insights.js';
import { answerQuestionWithGrounding, verifyCitations, type QaContext } from '../src/llm/qaService.js';
import { RepoSearchIndex } from '../src/search/searchEngine.js';
import type { RawCommitRecord } from '../src/git/gitRunner.js';

describe('authorNormalizer', () => {
  it('canonicalizes authors and resolves GitHub noreply avatars', () => {
    const noreply = parseGitHubNoreplyUsername('987654+octocat@users.noreply.github.com');
    expect(noreply).toEqual({ githubId: '987654', username: 'octocat' });

    const records: RawCommitRecord[] = [
      {
        sha: 'a'.repeat(40),
        shortSha: 'aaaaaaa',
        parents: [],
        authorName: 'Octo Cat',
        authorEmail: '987654+octocat@users.noreply.github.com',
        committerName: 'Octo Cat',
        committerEmail: '987654+octocat@users.noreply.github.com',
        authoredAt: '2026-01-01T10:00:00Z',
        committedAt: '2026-01-01T10:00:00Z',
        refs: [],
        subject: 'init',
        body: '',
        files: [],
        additions: 10,
        deletions: 2,
      },
      {
        sha: 'b'.repeat(40),
        shortSha: 'bbbbbbb',
        parents: ['a'.repeat(40)],
        authorName: 'Octo Cat',
        authorEmail: 'octo@example.com',
        committerName: 'Octo Cat',
        committerEmail: 'octo@example.com',
        authoredAt: '2026-01-02T10:00:00Z',
        committedAt: '2026-01-02T10:00:00Z',
        refs: [],
        subject: 'second',
        body: '',
        files: [],
        additions: 5,
        deletions: 1,
      },
    ];

    const { authors, commitAuthorIds } = canonicalizeAuthors(records);
    expect(authors).toHaveLength(1);
    expect(authors[0]?.commitCount).toBe(2);
    expect(authors[0]?.avatar.source).toBe('github-noreply');
    expect(authors[0]?.avatar.url).toBe('https://avatars.githubusercontent.com/u/987654?v=4');
    expect(commitAuthorIds.get('a'.repeat(40))).toBe(commitAuthorIds.get('b'.repeat(40)));
  });
});

describe('dependencyGraph', () => {
  it('extracts JS/TS (with tsconfig aliases), Python, and Java dependencies', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dep-graph-test-'));
    try {
      await fs.mkdir(path.join(tmpDir, 'src/utils'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'py/pkg'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'java/com/acme'), { recursive: true });

      await fs.writeFile(
        path.join(tmpDir, 'tsconfig.json'),
        `{
          // JSONC comment
          "compilerOptions": {
            "baseUrl": ".",
            "paths": {
              "@utils/*": ["src/utils/*"]
            },
          }
        }`,
      );
      await fs.writeFile(
        path.join(tmpDir, 'src/index.ts'),
        `import { helper } from '@utils/helper.js';\nexport * from './local.js';`,
      );
      await fs.writeFile(path.join(tmpDir, 'src/local.ts'), `export const x = 1;`);
      await fs.writeFile(path.join(tmpDir, 'src/utils/helper.ts'), `export const helper = () => 42;`);

      await fs.writeFile(path.join(tmpDir, 'py/pkg/__init__.py'), ``);
      await fs.writeFile(path.join(tmpDir, 'py/pkg/core.py'), `def run(): pass`);
      await fs.writeFile(path.join(tmpDir, 'py/pkg/app.py'), `from .core import run`);

      await fs.writeFile(
        path.join(tmpDir, 'java/com/acme/Service.java'),
        `package com.acme;\npublic class Service {}`,
      );
      await fs.writeFile(
        path.join(tmpDir, 'java/com/acme/Main.java'),
        `package com.acme;\nimport com.acme.Service;\npublic class Main {}`,
      );

      const tracked = [
        'tsconfig.json',
        'src/index.ts',
        'src/local.ts',
        'src/utils/helper.ts',
        'py/pkg/__init__.py',
        'py/pkg/core.py',
        'py/pkg/app.py',
        'java/com/acme/Service.java',
        'java/com/acme/Main.java',
      ];

      const graph = await buildDependencyGraph('repo-1', tmpDir, tracked, new Map());
      expect(graph.tsconfigAliasesUsed).toBe(true);

      const edgePairs = graph.edges.map((e) => `${e.source}->${e.target}`);
      expect(edgePairs).toContain('src/index.ts->src/utils/helper.ts');
      expect(edgePairs).toContain('src/index.ts->src/local.ts');
      expect(edgePairs).toContain('py/pkg/app.py->py/pkg/core.py');
      expect(edgePairs).toContain('java/com/acme/Main.java->java/com/acme/Service.java');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('graphLayout & insights', () => {
  it('computes lanes, edges, hotspots, co-changes, and missing files', () => {
    const commits: CommitNode[] = [
      {
        sha: '3'.repeat(40),
        shortSha: '3333333',
        parents: ['2'.repeat(40), '1'.repeat(40)],
        authorId: 'auth1',
        authorName: 'Alice',
        authorEmail: 'alice@example.com',
        committerName: 'Alice',
        committerEmail: 'alice@example.com',
        authoredAt: '2026-01-03T00:00:00Z',
        committedAt: '2026-01-03T00:00:00Z',
        subject: 'merge feature and delete legacy.ts',
        body: '',
        refs: ['HEAD -> main'],
        additions: 10,
        deletions: 20,
        filesChangedCount: 2,
        isMerge: true,
        files: [
          { path: 'src/a.ts', status: 'M', additions: 10, deletions: 0, isBinary: false },
          { path: 'src/legacy.ts', status: 'D', additions: 0, deletions: 20, isBinary: false },
        ],
      },
      {
        sha: '2'.repeat(40),
        shortSha: '2222222',
        parents: ['1'.repeat(40)],
        authorId: 'auth1',
        authorName: 'Alice',
        authorEmail: 'alice@example.com',
        committerName: 'Alice',
        committerEmail: 'alice@example.com',
        authoredAt: '2026-01-02T00:00:00Z',
        committedAt: '2026-01-02T00:00:00Z',
        subject: 'update a and b',
        body: '',
        refs: [],
        additions: 15,
        deletions: 5,
        filesChangedCount: 2,
        isMerge: false,
        files: [
          { path: 'src/a.ts', status: 'M', additions: 10, deletions: 2, isBinary: false },
          { path: 'src/b.ts', status: 'M', additions: 5, deletions: 3, isBinary: false },
        ],
      },
      {
        sha: '1'.repeat(40),
        shortSha: '1111111',
        parents: [],
        authorId: 'auth1',
        authorName: 'Alice',
        authorEmail: 'alice@example.com',
        committerName: 'Alice',
        committerEmail: 'alice@example.com',
        authoredAt: '2026-01-01T00:00:00Z',
        committedAt: '2026-01-01T00:00:00Z',
        subject: 'initial commit',
        body: '',
        refs: [],
        additions: 30,
        deletions: 0,
        filesChangedCount: 3,
        isMerge: false,
        files: [
          { path: 'src/a.ts', status: 'A', additions: 10, deletions: 0, isBinary: false },
          { path: 'src/b.ts', status: 'A', additions: 10, deletions: 0, isBinary: false },
          { path: 'src/legacy.ts', status: 'A', additions: 10, deletions: 0, isBinary: false },
        ],
      },
    ];

    const layout = computeCommitGraphLayout(commits);
    expect(layout.totalCommits).toBe(3);
    expect(layout.edges.some((e) => e.isMergeEdge)).toBe(true);

    const headSet = new Set(['src/a.ts', 'src/b.ts']);
    const hotspots = computeHotspots('r1', commits, headSet);
    expect(hotspots.files[0]?.path).toBe('src/a.ts');

    const coChanges = computeCoChanges('r1', commits);
    expect(coChanges.pairs.some((p) => p.fileA === 'src/a.ts' && p.fileB === 'src/b.ts')).toBe(true);

    const missing = computeMissingFiles('r1', commits, headSet);
    expect(missing.totalMissing).toBe(1);
    expect(missing.files[0]?.path).toBe('src/legacy.ts');
    expect(missing.files[0]?.status).toBe('deleted');
  });
});

describe('qaService citation verification & grounding', () => {
  const realSha = '1234567890abcdef1234567890abcdef12345678';
  const commits: CommitNode[] = [
    {
      sha: realSha,
      shortSha: '1234567',
      parents: [],
      authorId: 'a1',
      authorName: 'Bob',
      authorEmail: 'bob@example.com',
      committerName: 'Bob',
      committerEmail: 'bob@example.com',
      authoredAt: '2026-01-01T00:00:00Z',
      committedAt: '2026-01-01T00:00:00Z',
      subject: 'implement token bucket rate limiter',
      body: '',
      refs: [],
      additions: 40,
      deletions: 0,
      filesChangedCount: 1,
      isMerge: false,
      files: [{ path: 'src/rateLimiter.ts', status: 'A', additions: 40, deletions: 0, isBinary: false }],
    },
  ];

  const ctx: QaContext = {
    repoId: 'test-repo',
    repoPath: os.tmpdir(),
    commits,
    commitBySha: new Map([[realSha, commits[0]!]]),
    headFilesSet: new Set(['src/rateLimiter.ts']),
    allKnownFilesSet: new Set(['src/rateLimiter.ts']),
    missingFiles: { repoId: 'test-repo', totalMissing: 0, files: [] },
    dependencyGraph: {
      repoId: 'test-repo',
      generatedAt: '2026-01-01T00:00:00Z',
      nodes: [],
      edges: [],
      unresolvedSpecifiers: [],
      tsconfigAliasesUsed: false,
    },
    searchIndex: new RepoSearchIndex(commits),
  };

  it('verifies valid citations and rejects hallucinated SHAs or files', () => {
    const ok = verifyCitations(
      'Added in [commit:1234567] modifying [file:src/rateLimiter.ts].',
      ctx,
    );
    expect(ok.allValid).toBe(true);
    expect(ok.verifiedCount).toBe(2);
    expect(ok.rejectedCount).toBe(0);

    const bad = verifyCitations(
      'Fake [commit:deadbeef] touched [file:src/nope.ts].',
      ctx,
    );
    expect(bad.allValid).toBe(false);
    expect(bad.rejectedCount).toBe(2);
  });

  it('uses deterministic fallback without API key and refuses when evidence is missing', async () => {
    const noKeySettings = { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '' };

    const grounded = await answerQuestionWithGrounding(
      ctx,
      { question: 'How was the rate limiter implemented?' },
      noKeySettings,
    );
    expect(grounded.mode).toBe('deterministic-fallback');
    expect(grounded.insufficientEvidence).toBe(false);
    expect(grounded.verification.allValid).toBe(true);

    const refusal = await answerQuestionWithGrounding(
      ctx,
      { question: 'Where is quantumBlockchainCompiler configured?' },
      noKeySettings,
    );
    expect(refusal.mode).toBe('refusal');
    expect(refusal.insufficientEvidence).toBe(true);
  });

  it('rejects LLM responses with unverified citations', async () => {
    const keySettings = { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-test' };

    const badLlmRes = await answerQuestionWithGrounding(
      ctx,
      { question: 'How was the rate limiter implemented?' },
      keySettings,
      async () => 'It was implemented in [commit:badc0de] inside [file:src/invented.ts].',
    );
    expect(badLlmRes.mode).toBe('refusal');
    expect(badLlmRes.insufficientEvidence).toBe(true);
    expect(badLlmRes.verification.rejectedCount).toBe(2);

    const goodLlmRes = await answerQuestionWithGrounding(
      ctx,
      { question: 'How was the rate limiter implemented?' },
      keySettings,
      async () => 'The token bucket rate limiter was added in [commit:1234567] at [file:src/rateLimiter.ts].',
    );
    expect(goodLlmRes.mode).toBe('llm');
    expect(goodLlmRes.insufficientEvidence).toBe(false);
    expect(goodLlmRes.verification.allValid).toBe(true);
  });
});
