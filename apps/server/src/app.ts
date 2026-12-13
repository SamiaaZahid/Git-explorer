import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import { loadAppConfig, SettingsStore } from './config/env.js';
import { RepoManager } from './git/repoManager.js';
import type { LlmCompletionFn } from './llm/qaService.js';

export interface BuildAppOptions {
  repoCacheDir?: string;
  settingsStore?: SettingsStore;
  completionFn?: LlmCompletionFn;
}

const AnalyzeSchema = z.object({
  source: z.string().min(1),
  forceRefresh: z.boolean().optional(),
  async: z.boolean().optional(),
});

const SettingsUpdateSchema = z.object({
  baseUrl: z.string().optional(),
  model: z.string().optional(),
  apiKey: z.string().optional(),
});

const RangeSummarySchema = z.object({
  fromRef: z.string().min(1),
  toRef: z.string().min(1),
});

const ChatSchema = z.object({
  question: z.string().min(1),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
        timestamp: z.string(),
      }),
    )
    .optional(),
  pickaxeTerm: z.string().optional(),
  maxEvidence: z.number().int().min(1).max(30).optional(),
});

export async function buildApp(options: BuildAppOptions = {}): Promise<{
  app: FastifyInstance;
  repoManager: RepoManager;
  settingsStore: SettingsStore;
}> {
  const config = loadAppConfig();
  const settingsStore = options.settingsStore ?? new SettingsStore(config.defaultLlm);
  const repoCacheDir = options.repoCacheDir ?? config.repoCacheDir;
  const repoManager = new RepoManager(repoCacheDir, settingsStore, options.completionFn);

  const app = Fastify({
    logger: false,
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, true);
        return;
      }
      try {
        const { hostname } = new URL(origin);
        if (
          origin === 'https://git-explorer-gold.vercel.app' ||
          hostname.endsWith('.vercel.app') ||
          hostname === 'localhost' ||
          hostname === '127.0.0.1'
        ) {
          cb(null, true);
          return;
        }
      } catch {
        // invalid origin URL
      }
      cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  const registerApiRoutes = async (router: FastifyInstance) => {
    router.get('/health', async () => ({
      ok: true,
      repoCacheDir: repoManager.getCacheDir(),
      timestamp: new Date().toISOString(),
    }));

    // Settings routes
    router.get('/settings', async () => {
      return settingsStore.getPublicSettings();
    });

    router.put('/settings', async (request, reply) => {
      const parsed = SettingsUpdateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid settings payload', details: parsed.error.flatten() });
      }
      return settingsStore.update(parsed.data);
    });

    router.post('/settings/reset', async () => {
      return settingsStore.reset();
    });

    // Repository listing and analysis
    router.get('/repos', async () => {
      return { repos: repoManager.listRepos() };
    });

    router.post('/repos/analyze', async (request, reply) => {
      const parsed = AnalyzeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid analyze payload', details: parsed.error.flatten() });
      }

      if (parsed.data.async) {
        const progress = repoManager.startAnalysisBackground(
          parsed.data.source,
          parsed.data.forceRefresh ?? false,
        );
        return reply.status(202).send(progress);
      }

      try {
        const progress = await repoManager.analyzeRepository(
          parsed.data.source,
          parsed.data.forceRefresh ?? false,
        );
        return progress;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return reply.status(400).send({ error: msg });
      }
    });

    router.get<{ Params: { repoId: string } }>('/repos/:repoId/status', async (request, reply) => {
      const progress = repoManager.getProgress(request.params.repoId);
      if (!progress) {
        return reply.status(404).send({ error: 'Repository not found' });
      }
      return progress;
    });

    router.get<{ Params: { repoId: string } }>('/repos/:repoId/summary', async (request, reply) => {
      const repo = repoManager.getRepo(request.params.repoId);
      if (!repo) {
        return reply.status(404).send({ error: 'Repository not analyzed or still in progress' });
      }
      return repo.summary;
    });

    router.get<{
      Params: { repoId: string };
      Querystring: { offset?: string; limit?: string; authorId?: string; branch?: string; q?: string };
    }>('/repos/:repoId/commits', async (request, reply) => {
      const repo = repoManager.getRepo(request.params.repoId);
      if (!repo) {
        return reply.status(404).send({ error: 'Repository not found' });
      }

      const offset = Math.max(0, Number.parseInt(request.query.offset ?? '0', 10) || 0);
      const rawLimit = request.query.limit;
      const limit =
        rawLimit === 'all'
          ? repo.commits.length
          : Math.max(1, Number.parseInt(rawLimit ?? '200', 10) || 200);

      let filtered = repo.commits;
      if (request.query.authorId) {
        filtered = filtered.filter((c) => c.authorId === request.query.authorId);
      }
      if (request.query.q) {
        const q = request.query.q.toLowerCase();
        filtered = filtered.filter(
          (c) =>
            c.subject.toLowerCase().includes(q) ||
            c.sha.toLowerCase().startsWith(q) ||
            c.authorName.toLowerCase().includes(q) ||
            c.files.some((f) => f.path.toLowerCase().includes(q)),
        );
      }

      return {
        repoId: request.params.repoId,
        total: filtered.length,
        offset,
        limit,
        commits: filtered.slice(offset, offset + limit),
      };
    });

    router.get<{ Params: { repoId: string } }>('/repos/:repoId/graph', async (request, reply) => {
      const repo = repoManager.getRepo(request.params.repoId);
      if (!repo) {
        return reply.status(404).send({ error: 'Repository not found' });
      }
      return repo.graphLayout;
    });

    router.get<{ Params: { repoId: string; sha: string } }>(
      '/repos/:repoId/commits/:sha',
      async (request, reply) => {
        const detail = repoManager.getCommitDetail(request.params.repoId, request.params.sha);
        if (!detail) {
          return reply.status(404).send({ error: 'Commit or repository not found' });
        }
        return detail;
      },
    );

    router.get<{ Params: { repoId: string; sha: string } }>(
      '/repos/:repoId/commits/:sha/diff',
      async (request, reply) => {
        const diff = await repoManager.getCommitDiffResponse(
          request.params.repoId,
          request.params.sha,
        );
        if (!diff) {
          return reply.status(404).send({ error: 'Commit or repository not found' });
        }
        return diff;
      },
    );

    router.get<{ Params: { repoId: string } }>('/repos/:repoId/authors', async (request, reply) => {
      const repo = repoManager.getRepo(request.params.repoId);
      if (!repo) {
        return reply.status(404).send({ error: 'Repository not found' });
      }
      return {
        repoId: request.params.repoId,
        authors: repo.authors,
      };
    });

    router.get<{ Params: { repoId: string } }>(
      '/repos/:repoId/dependencies',
      async (request, reply) => {
        const repo = repoManager.getRepo(request.params.repoId);
        if (!repo) {
          return reply.status(404).send({ error: 'Repository not found' });
        }
        return repo.dependencyGraph;
      },
    );

    router.get<{ Params: { repoId: string } }>('/repos/:repoId/hotspots', async (request, reply) => {
      const repo = repoManager.getRepo(request.params.repoId);
      if (!repo) {
        return reply.status(404).send({ error: 'Repository not found' });
      }
      return repo.hotspots;
    });

    router.get<{ Params: { repoId: string } }>(
      '/repos/:repoId/co-changes',
      async (request, reply) => {
        const repo = repoManager.getRepo(request.params.repoId);
        if (!repo) {
          return reply.status(404).send({ error: 'Repository not found' });
        }
        return repo.coChanges;
      },
    );

    router.get<{ Params: { repoId: string } }>(
      '/repos/:repoId/missing-files',
      async (request, reply) => {
        const repo = repoManager.getRepo(request.params.repoId);
        if (!repo) {
          return reply.status(404).send({ error: 'Repository not found' });
        }
        return repo.missingFiles;
      },
    );

    router.get<{ Params: { repoId: string } }>(
      '/repos/:repoId/learning-path',
      async (request, reply) => {
        const repo = repoManager.getRepo(request.params.repoId);
        if (!repo) {
          return reply.status(404).send({ error: 'Repository not found' });
        }
        return repo.learningPath;
      },
    );

    router.post<{ Params: { repoId: string } }>(
      '/repos/:repoId/range-summary',
      async (request, reply) => {
        const parsed = RangeSummarySchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({ error: 'Invalid range summary payload', details: parsed.error.flatten() });
        }
        try {
          const result = await repoManager.summarizeRange(request.params.repoId, parsed.data);
          if (!result) {
            return reply.status(404).send({ error: 'Repository not found' });
          }
          return result;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return reply.status(400).send({ error: msg });
        }
      },
    );

    router.get<{
      Params: { repoId: string };
      Querystring: { q?: string; pickaxe?: string; limit?: string };
    }>('/repos/:repoId/search', async (request, reply) => {
      const q = request.query.q?.trim() ?? '';
      if (!q) {
        return reply.status(400).send({ error: 'Query parameter "q" is required' });
      }
      const pickaxe = request.query.pickaxe === 'true' || request.query.pickaxe === '1';
      const limit = Math.min(100, Math.max(1, Number.parseInt(request.query.limit ?? '25', 10) || 25));

      const result = await repoManager.searchRepo(request.params.repoId, q, pickaxe, limit);
      if (!result) {
        return reply.status(404).send({ error: 'Repository not found' });
      }
      return result;
    });

    router.post<{ Params: { repoId: string } }>('/repos/:repoId/chat', async (request, reply) => {
      const parsed = ChatSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid chat payload', details: parsed.error.flatten() });
      }

      const result = await repoManager.askQuestion(request.params.repoId, parsed.data);
      if (!result) {
        return reply.status(404).send({ error: 'Repository not found' });
      }
      return result;
    });
  };

  await app.register(registerApiRoutes, { prefix: '/api' });
  await app.register(registerApiRoutes);

  return { app, repoManager, settingsStore };
}
