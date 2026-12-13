import MiniSearch from 'minisearch';
import type { CommitNode, SearchHit, SearchResponse } from '@git-explorer/shared';
import { runPickaxeSearch } from '../git/gitRunner.js';

interface IndexedCommitDoc {
  id: string;
  sha: string;
  shortSha: string;
  subject: string;
  body: string;
  authorName: string;
  authorEmail: string;
  authoredAt: string;
  filesText: string;
  filesList: string[];
}

export class RepoSearchIndex {
  private readonly miniSearch: MiniSearch<IndexedCommitDoc>;
  private readonly commitMap = new Map<string, CommitNode>();

  constructor(commits: CommitNode[]) {
    this.miniSearch = new MiniSearch<IndexedCommitDoc>({
      fields: ['subject', 'body', 'authorName', 'authorEmail', 'filesText', 'shortSha', 'sha'],
      storeFields: ['sha', 'shortSha', 'subject', 'authorName', 'authoredAt', 'filesList'],
      searchOptions: {
        boost: { subject: 3, filesText: 2.5, shortSha: 4, authorName: 1.5, body: 1 },
        prefix: true,
        fuzzy: 0.15,
      },
    });

    const docs: IndexedCommitDoc[] = [];
    for (const c of commits) {
      this.commitMap.set(c.sha, c);
      const filePaths = c.files.map((f) => f.path);
      docs.push({
        id: c.sha,
        sha: c.sha,
        shortSha: c.shortSha,
        subject: c.subject,
        body: c.body,
        authorName: c.authorName,
        authorEmail: c.authorEmail,
        authoredAt: c.authoredAt,
        filesText: filePaths.join(' '),
        filesList: filePaths,
      });
    }

    if (docs.length > 0) {
      this.miniSearch.addAll(docs);
    }
  }

  searchCommits(query: string, limit = 25): SearchHit[] {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const results = this.miniSearch.search(trimmed);
    return results.slice(0, limit).map((r) => {
      const commit = this.commitMap.get(String(r.id));
      const files = commit ? commit.files.map((f) => f.path) : [];
      return {
        sha: String(r.id),
        shortSha: commit?.shortSha ?? String(r.id).slice(0, 7),
        subject: commit?.subject ?? '',
        authorName: commit?.authorName ?? '',
        authoredAt: commit?.authoredAt ?? '',
        matchedFiles: files.slice(0, 10),
        score: Number(r.score.toFixed(3)),
        source: 'minisearch' as const,
      };
    });
  }

  async searchWithPickaxe(
    repoId: string,
    repoPath: string,
    query: string,
    usePickaxe: boolean,
    limit = 25,
  ): Promise<SearchResponse> {
    const miniHits = this.searchCommits(query, limit);
    if (!usePickaxe) {
      return {
        repoId,
        query,
        pickaxe: false,
        hits: miniHits,
      };
    }

    const pickaxeMatches = await runPickaxeSearch(repoPath, query, limit);
    const seen = new Set(miniHits.map((h) => h.sha));
    const combined: SearchHit[] = [...miniHits];

    for (const match of pickaxeMatches) {
      const commit = this.commitMap.get(match.sha);
      if (seen.has(match.sha)) {
        const existing = combined.find((h) => h.sha === match.sha);
        if (existing) {
          existing.score = Number((existing.score + 5).toFixed(3));
          existing.matchedFiles = [...new Set([...existing.matchedFiles, ...match.files])].slice(0, 10);
        }
        continue;
      }
      seen.add(match.sha);
      combined.push({
        sha: match.sha,
        shortSha: commit?.shortSha ?? match.sha.slice(0, 7),
        subject: commit?.subject ?? '',
        authorName: commit?.authorName ?? '',
        authoredAt: commit?.authoredAt ?? '',
        matchedFiles: match.files.slice(0, 10),
        score: 10,
        source: 'pickaxe',
      });
    }

    combined.sort((a, b) => b.score - a.score);

    return {
      repoId,
      query,
      pickaxe: true,
      hits: combined.slice(0, limit),
    };
  }
}
