import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { SettingsStore } from '../src/config/env.js';

const execFileAsync = promisify(execFile);

async function git(cwd: string, args: string[]) {
  await execFileAsync('git', args, { cwd, windowsHide: true });
}

describe('Fastify backend integration (full history >100 commits, endpoints, pickaxe, settings)', () => {
  let tmpRepoDir = '';
  let tmpCacheDir = '';
  let repoId = '';
  let headSha = '';
  let app: Awaited<ReturnType<typeof buildApp>>['app'];

  beforeAll(async () => {
    tmpRepoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'git-explorer-int-repo-'));
    tmpCacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'git-explorer-int-cache-'));

    await git(tmpRepoDir, ['init', '-b', 'main']);
    await git(tmpRepoDir, ['config', 'user.name', 'Ada Lovelace']);
    await git(tmpRepoDir, ['config', 'user.email', '42+ada@users.noreply.github.com']);

    await fs.mkdir(path.join(tmpRepoDir, 'src'), { recursive: true });
    await fs.writeFile(
      path.join(tmpRepoDir, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@app/*': ['src/*'] } } }),
    );
    await fs.writeFile(
      path.join(tmpRepoDir, 'src/core.ts'),
      'export function computeMagicNumber() { return 777; }\n',
    );
    await fs.writeFile(
      path.join(tmpRepoDir, 'src/obsolete.ts'),
      'export const legacyFlag = true;\n',
    );
    await git(tmpRepoDir, ['add', '.']);
    await git(tmpRepoDir, ['commit', '-m', 'chore: initial setup']);

    // Create 120 incremental commits to verify there is NO 100-commit cap
    for (let i = 1; i <= 120; i++) {
      const content = `export function computeMagicNumber() { return ${777 + i}; }\n`;
      await fs.writeFile(path.join(tmpRepoDir, 'src/core.ts'), content);
      await fs.writeFile(path.join(tmpRepoDir, 'src/app.ts'), `import { computeMagicNumber } from '@app/core.js';\nexport const v = ${i} + computeMagicNumber();\n`);
      if (i === 1) {
        await git(tmpRepoDir, ['add', 'src/app.ts']);
      }
      await git(tmpRepoDir, ['commit', '-am', `feat: iteration ${i}`]);
    }

    // Delete obsolete file and introduce unique pickaxe token
    await fs.rm(path.join(tmpRepoDir, 'src/obsolete.ts'));
    await fs.writeFile(
      path.join(tmpRepoDir, 'src/limiter.ts'),
      'export const PICKAXE_SENTINEL_XYZ = "token-bucket-v2";\n',
    );
    await git(tmpRepoDir, ['add', '.']);
    await git(tmpRepoDir, ['commit', '-m', 'refactor: remove obsolete and add limiter']);

    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: tmpRepoDir });
    headSha = stdout.trim();

    const settingsStore = new SettingsStore({
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: '',
    });

    const built = await buildApp({
      repoCacheDir: tmpCacheDir,
      settingsStore,
    });
    app = built.app;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    if (tmpRepoDir) await fs.rm(tmpRepoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    if (tmpCacheDir) await fs.rm(tmpCacheDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it('analyzes full repo history (>100 commits) and serves all analytical endpoints', async () => {
    const analyzeRes = await app.inject({
      method: 'POST',
      url: '/api/repos/analyze',
      payload: { source: tmpRepoDir },
    });
    expect(analyzeRes.statusCode).toBe(200);
    const progress = analyzeRes.json();
    expect(progress.stage).toBe('ready');
    expect(progress.processedCommits).toBe(122);
    repoId = progress.repoId;

    const summaryRes = await app.inject({ method: 'GET', url: `/api/repos/${repoId}/summary` });
    expect(summaryRes.statusCode).toBe(200);
    const summary = summaryRes.json();
    expect(summary.totalCommits).toBe(122);
    expect(summary.headSha).toBe(headSha);

    const commitsRes = await app.inject({
      method: 'GET',
      url: `/api/repos/${repoId}/commits?limit=all`,
    });
    expect(commitsRes.statusCode).toBe(200);
    expect(commitsRes.json().commits).toHaveLength(122);

    const graphRes = await app.inject({ method: 'GET', url: `/api/repos/${repoId}/graph` });
    expect(graphRes.statusCode).toBe(200);
    expect(graphRes.json().totalCommits).toBe(122);

    const diffRes = await app.inject({
      method: 'GET',
      url: `/api/repos/${repoId}/commits/${headSha}/diff`,
    });
    expect(diffRes.statusCode).toBe(200);
    expect(diffRes.json().files.length).toBeGreaterThanOrEqual(2);

    const authorsRes = await app.inject({ method: 'GET', url: `/api/repos/${repoId}/authors` });
    expect(authorsRes.statusCode).toBe(200);
    expect(authorsRes.json().authors[0].avatar.source).toBe('github-noreply');

    const depsRes = await app.inject({ method: 'GET', url: `/api/repos/${repoId}/dependencies` });
    expect(depsRes.statusCode).toBe(200);
    expect(depsRes.json().tsconfigAliasesUsed).toBe(true);
    expect(
      depsRes.json().edges.some((e: { source: string; target: string }) => e.source === 'src/app.ts' && e.target === 'src/core.ts'),
    ).toBe(true);

    const hotspotsRes = await app.inject({ method: 'GET', url: `/api/repos/${repoId}/hotspots` });
    expect(hotspotsRes.statusCode).toBe(200);
    expect(hotspotsRes.json().files[0].path).toBe('src/core.ts');

    const coChangeRes = await app.inject({ method: 'GET', url: `/api/repos/${repoId}/co-changes` });
    expect(coChangeRes.statusCode).toBe(200);
    expect(coChangeRes.json().pairs.length).toBeGreaterThan(0);

    const missingRes = await app.inject({ method: 'GET', url: `/api/repos/${repoId}/missing-files` });
    expect(missingRes.statusCode).toBe(200);
    expect(missingRes.json().files[0].path).toBe('src/obsolete.ts');

    const learningRes = await app.inject({ method: 'GET', url: `/api/repos/${repoId}/learning-path` });
    expect(learningRes.statusCode).toBe(200);
    expect(learningRes.json().steps.length).toBeGreaterThan(0);

    const rangeRes = await app.inject({
      method: 'POST',
      url: `/api/repos/${repoId}/range-summary`,
      payload: { fromRef: 'HEAD~5', toRef: 'HEAD' },
    });
    expect(rangeRes.statusCode).toBe(200);
    expect(rangeRes.json().stats.commitCount).toBe(5);

    const searchRes = await app.inject({
      method: 'GET',
      url: `/api/repos/${repoId}/search?q=PICKAXE_SENTINEL_XYZ&pickaxe=true`,
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json().hits.some((h: { sha: string }) => h.sha === headSha)).toBe(true);

    const chatRes = await app.inject({
      method: 'POST',
      url: `/api/repos/${repoId}/chat`,
      payload: { question: 'Which commit introduced PICKAXE_SENTINEL_XYZ?' },
    });
    expect(chatRes.statusCode).toBe(200);
    expect(chatRes.json().mode).toBe('deterministic-fallback');
    expect(chatRes.json().verification.allValid).toBe(true);

    // Settings override test
    const putSettings = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { model: 'gpt-4.1', apiKey: 'sk-1234567890' },
    });
    expect(putSettings.statusCode).toBe(200);
    expect(putSettings.json().model).toBe('gpt-4.1');
    expect(putSettings.json().hasApiKey).toBe(true);
    expect(putSettings.json().source).toBe('runtime-override');
  });
});
