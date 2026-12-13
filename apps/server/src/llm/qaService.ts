import type {
  ChatCitation,
  ChatRequest,
  ChatResponse,
  CitationVerificationResult,
  CommitNode,
  DependencyGraph,
  EvidenceSnippet,
  LlmSettings,
  MissingFilesReport,
} from '@git-explorer/shared';
import { runPickaxeSearch } from '../git/gitRunner.js';
import type { RepoSearchIndex } from '../search/searchEngine.js';

export interface QaContext {
  repoId: string;
  repoPath: string;
  commits: CommitNode[];
  commitBySha: Map<string, CommitNode>;
  headFilesSet: Set<string>;
  allKnownFilesSet: Set<string>;
  missingFiles: MissingFilesReport;
  dependencyGraph: DependencyGraph;
  searchIndex: RepoSearchIndex;
}

export type LlmCompletionFn = (
  settings: LlmSettings,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
) => Promise<string>;

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'of',
  'to',
  'in',
  'for',
  'on',
  'with',
  'at',
  'by',
  'from',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'what',
  'which',
  'who',
  'when',
  'where',
  'why',
  'how',
  'did',
  'do',
  'does',
  'can',
  'could',
  'should',
  'would',
  'this',
  'that',
  'these',
  'those',
  'it',
  'its',
  'about',
  'into',
  'file',
  'files',
  'commit',
  'commits',
  'repo',
  'repository',
  'code',
  'change',
  'changes',
  'changed',
  'history',
  'tell',
  'me',
  'explain',
  'show',
  'find',
]);

export function extractSearchTerms(question: string, explicitPickaxe?: string): {
  queryString: string;
  pickaxeTerms: string[];
  keywords: string[];
} {
  const quoted: string[] = [];
  const quoteRe = /["'`]([^"'`]{2,80})["'`]/g;
  for (const m of question.matchAll(quoteRe)) {
    if (m[1]) quoted.push(m[1].trim());
  }

  const rawTokens = question
    .replace(/[^\w./\-@]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const keywords = rawTokens.filter((t) => !STOP_WORDS.has(t.toLowerCase()));

  // Prioritize code-like tokens (camelCase, snake_case, paths, quoted strings) for pickaxe
  const codeLike = keywords.filter(
    (t) =>
      /[A-Z]/.test(t.slice(1)) ||
      t.includes('_') ||
      t.includes('/') ||
      t.includes('.') ||
      t.includes('-'),
  );

  const pickaxeTerms = [
    ...(explicitPickaxe?.trim() ? [explicitPickaxe.trim()] : []),
    ...quoted,
    ...codeLike,
  ];
  if (pickaxeTerms.length === 0 && keywords.length > 0) {
    // Use longest keyword as fallback pickaxe candidate
    const sorted = [...keywords].sort((a, b) => b.length - a.length);
    if (sorted[0] && sorted[0].length >= 4) {
      pickaxeTerms.push(sorted[0]);
    }
  }

  return {
    queryString: keywords.join(' ') || question.trim(),
    pickaxeTerms: [...new Set(pickaxeTerms)].slice(0, 3),
    keywords,
  };
}

export async function retrieveEvidence(
  ctx: QaContext,
  request: ChatRequest,
): Promise<EvidenceSnippet[]> {
  const maxEvidence = Math.min(Math.max(request.maxEvidence ?? 12, 3), 25);
  const { queryString, pickaxeTerms, keywords } = extractSearchTerms(
    request.question,
    request.pickaxeTerm,
  );

  const snippets: EvidenceSnippet[] = [];
  const seenIds = new Set<string>();

  const pushSnippet = (s: EvidenceSnippet) => {
    if (seenIds.has(s.id)) return;
    seenIds.add(s.id);
    snippets.push(s);
  };

  // 1. MiniSearch across full commit history
  const searchHits = ctx.searchIndex.searchCommits(queryString, maxEvidence);
  for (const hit of searchHits) {
    const commit = ctx.commitBySha.get(hit.sha);
    if (!commit) continue;
    const filesPreview = commit.files
      .slice(0, 8)
      .map((f) => `${f.status} ${f.path} (+${f.additions}/-${f.deletions})`)
      .join(', ');
    pushSnippet({
      id: `commit:${commit.sha}`,
      kind: 'commit',
      sha: commit.sha,
      shortSha: commit.shortSha,
      authorName: commit.authorName,
      authoredAt: commit.authoredAt,
      title: `${commit.shortSha}: ${commit.subject}`,
      excerpt: `${commit.subject}${commit.body ? `\n${commit.body.slice(0, 300)}` : ''}\nFiles: ${filesPreview || '(no file changes)'}`,
      score: hit.score,
    });
  }

  // 2. Git pickaxe (`git log -S`) for code symbol / string changes
  for (const term of pickaxeTerms) {
    const pickaxeHits = await runPickaxeSearch(ctx.repoPath, term, 8);
    for (const p of pickaxeHits) {
      const commit = ctx.commitBySha.get(p.sha);
      if (!commit) continue;
      pushSnippet({
        id: `pickaxe:${commit.sha}:${term}`,
        kind: 'pickaxe',
        sha: commit.sha,
        shortSha: commit.shortSha,
        path: p.files[0],
        authorName: commit.authorName,
        authoredAt: commit.authoredAt,
        title: `Pickaxe match "${term}" in ${commit.shortSha}`,
        excerpt: `Commit ${commit.shortSha} ("${commit.subject}") modified lines matching "${term}" in: ${p.files.join(', ')}`,
        score: 12,
      });
    }
  }

  // 3. Direct file path matches in tracked/historical files
  const lowerKeywords = keywords.map((k) => k.toLowerCase());
  if (lowerKeywords.length > 0) {
    for (const filePath of ctx.allKnownFilesSet) {
      const lowerPath = filePath.toLowerCase();
      const matched = lowerKeywords.some((k) => k.length >= 3 && lowerPath.includes(k));
      if (!matched) continue;
      const existsAtHead = ctx.headFilesSet.has(filePath);
      const depNode = ctx.dependencyGraph.nodes.find((n) => n.path === filePath);
      const imports = ctx.dependencyGraph.edges
        .filter((e) => e.source === filePath)
        .map((e) => e.target)
        .slice(0, 6);
      const importedBy = ctx.dependencyGraph.edges
        .filter((e) => e.target === filePath)
        .map((e) => e.source)
        .slice(0, 6);

      pushSnippet({
        id: `file:${filePath}`,
        kind: 'file',
        path: filePath,
        title: `File ${filePath} (${existsAtHead ? 'present at HEAD' : 'historical/removed'})`,
        excerpt: `Path: ${filePath}. Status: ${existsAtHead ? 'tracked at HEAD' : 'removed from HEAD'}. Commits: ${depNode?.commitCount ?? 'unknown'}. Imports: [${imports.join(', ')}]. Imported by: [${importedBy.join(', ')}].`,
        score: 8,
      });
      if (snippets.length >= maxEvidence * 2) break;
    }
  }

  // 4. Missing / deleted files check if question asks about deleted/removed/missing or matches a missing path
  const asksAboutMissing = /\b(delet|remov|miss|rename|gone|dropped)\w*/i.test(request.question);
  for (const mf of ctx.missingFiles.files) {
    const pathMatches = lowerKeywords.some((k) => k.length >= 3 && mf.path.toLowerCase().includes(k));
    if (asksAboutMissing || pathMatches) {
      pushSnippet({
        id: `missing:${mf.path}`,
        kind: 'missing-file',
        sha: mf.deletedInSha,
        shortSha: mf.deletedInSha.slice(0, 7),
        path: mf.path,
        authorName: mf.deletedByName,
        authoredAt: mf.deletedAt,
        title: `Missing file ${mf.path} (${mf.status})`,
        excerpt: `File ${mf.path} was ${mf.status}${mf.renamedTo ? ` to ${mf.renamedTo}` : ''} in commit ${mf.deletedInSha.slice(0, 7)} by ${mf.deletedByName} on ${mf.deletedAt} (had ${mf.totalCommitsBeforeRemoval} commit(s)).`,
        score: pathMatches ? 14 : 6,
      });
    }
  }

  // 5. Broad repository overview / contributor / recent-history fallback
  // When no specific unmatched code symbol was requested, ground general questions
  // in recent commits and key tracked files so the user never hits a dead end.
  const hasSpecificUnmatchedSymbol =
    /\b[a-z]+[A-Z][A-Za-z0-9]{2,}\b|\b[a-z]+_[a-z0-9_]{2,}\b/.test(request.question);

  if (snippets.length === 0 && !hasSpecificUnmatchedSymbol) {
    for (const commit of ctx.commits.slice(0, 6)) {
      const filesPreview = commit.files
        .slice(0, 6)
        .map((f) => `${f.status} ${f.path} (+${f.additions}/-${f.deletions})`)
        .join(', ');
      pushSnippet({
        id: `commit:${commit.sha}`,
        kind: 'commit',
        sha: commit.sha,
        shortSha: commit.shortSha,
        authorName: commit.authorName,
        authoredAt: commit.authoredAt,
        title: `${commit.shortSha}: ${commit.subject}`,
        excerpt: `${commit.subject}${commit.body ? `\n${commit.body.slice(0, 220)}` : ''}\nFiles: ${filesPreview || '(no file changes)'}`,
        score: 5,
      });
    }

    const topNodes = [...ctx.dependencyGraph.nodes]
      .sort((a, b) => b.inDegree + b.outDegree + b.commitCount - (a.inDegree + a.outDegree + a.commitCount))
      .slice(0, 4);

    if (topNodes.length > 0) {
      for (const node of topNodes) {
        pushSnippet({
          id: `file:${node.path}`,
          kind: 'file',
          path: node.path,
          title: `Core module ${node.path}`,
          excerpt: `${node.path} (${node.commitCount} commits, ${node.inDegree} incoming imports, ${node.outDegree} outgoing imports).`,
          score: 4,
        });
      }
    } else {
      for (const filePath of Array.from(ctx.headFilesSet).slice(0, 4)) {
        pushSnippet({
          id: `file:${filePath}`,
          kind: 'file',
          path: filePath,
          title: `Tracked file ${filePath}`,
          excerpt: `${filePath} is tracked at HEAD.`,
          score: 3,
        });
      }
    }
  }

  snippets.sort((a, b) => b.score - a.score);
  return snippets.slice(0, maxEvidence);
}

export function resolveCommitByToken(
  token: string,
  commitBySha: Map<string, CommitNode>,
): CommitNode | undefined {
  const clean = token.trim().toLowerCase();
  if (!clean || clean.length < 6) return undefined;
  const exact = commitBySha.get(clean);
  if (exact) return exact;
  for (const [sha, commit] of commitBySha.entries()) {
    if (sha.toLowerCase().startsWith(clean)) {
      return commit;
    }
  }
  return undefined;
}

export function verifyCitations(answer: string, ctx: QaContext): CitationVerificationResult {
  const citations: ChatCitation[] = [];
  const seen = new Set<string>();

  // Match [commit:<sha>], [commit:<sha>:<path>], [file:<path>]
  const citationRe = /\[(commit|file):([^\]\s:]+)(?::([^\]]+))?\]/gi;

  for (const m of answer.matchAll(citationRe)) {
    const raw = m[0];
    if (seen.has(raw)) continue;
    seen.add(raw);

    const kindWord = (m[1] ?? '').toLowerCase();
    const arg1 = (m[2] ?? '').trim();
    const arg2 = m[3]?.trim();

    if (kindWord === 'commit' && arg2) {
      const commit = resolveCommitByToken(arg1, ctx.commitBySha);
      if (!commit) {
        citations.push({
          raw,
          kind: 'commit-file',
          sha: arg1,
          path: arg2,
          verified: false,
          reason: `Commit "${arg1}" does not exist in repository history.`,
        });
        continue;
      }
      const touched = commit.files.some((f) => f.path === arg2 || f.previousPath === arg2);
      const known = ctx.allKnownFilesSet.has(arg2);
      if (!touched && !known) {
        citations.push({
          raw,
          kind: 'commit-file',
          sha: commit.sha,
          path: arg2,
          verified: false,
          reason: `File "${arg2}" is not found in commit ${commit.shortSha} or repository history.`,
        });
      } else {
        citations.push({
          raw,
          kind: 'commit-file',
          sha: commit.sha,
          path: arg2,
          verified: true,
        });
      }
    } else if (kindWord === 'commit') {
      const commit = resolveCommitByToken(arg1, ctx.commitBySha);
      if (!commit) {
        citations.push({
          raw,
          kind: 'commit',
          sha: arg1,
          verified: false,
          reason: `Commit "${arg1}" does not exist in repository history.`,
        });
      } else {
        citations.push({
          raw,
          kind: 'commit',
          sha: commit.sha,
          verified: true,
        });
      }
    } else if (kindWord === 'file') {
      // Allow [file:path/to/file] (no colon inside path normally, or rejoin if Windows-like)
      const filePath = arg2 ? `${arg1}:${arg2}` : arg1;
      if (!ctx.allKnownFilesSet.has(filePath)) {
        citations.push({
          raw,
          kind: 'file',
          path: filePath,
          verified: false,
          reason: `File "${filePath}" does not exist in repository history or HEAD.`,
        });
      } else {
        citations.push({
          raw,
          kind: 'file',
          path: filePath,
          verified: true,
        });
      }
    }
  }

  const verifiedCount = citations.filter((c) => c.verified).length;
  const rejectedCount = citations.filter((c) => !c.verified).length;

  return {
    allValid: citations.length > 0 && rejectedCount === 0,
    verifiedCount,
    rejectedCount,
    citations,
  };
}

export async function defaultOpenAiCompatibleCompletion(
  settings: LlmSettings,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
): Promise<string> {
  const url = `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      temperature: 0.1,
      messages,
    }),
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`LLM request failed (${resp.status}): ${body.slice(0, 200)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('LLM returned an empty completion.');
  }
  return content;
}

export function buildDeterministicGroundedAnswer(
  question: string,
  evidence: EvidenceSnippet[],
): string {
  const q = question.toLowerCase();
  const isContributorQ = /\b(who|author|contributor|maintainer|team)\b/.test(q);
  const isRecentQ = /\b(recent|latest|last|changed|new|update)\b/.test(q);

  let intro = 'Here is what the repository history shows:';
  if (isContributorQ) {
    intro = 'Here are the contributors found in the matching commits:';
  } else if (isRecentQ) {
    intro = 'Here are the most recent changes from the repository history:';
  }

  const lines: string[] = [intro];

  for (const item of evidence.slice(0, 5)) {
    const shortSha = item.shortSha ?? item.sha?.slice(0, 7);
    if (item.sha && item.path) {
      lines.push(
        `- **${item.path}** — ${item.excerpt.split('\n')[0]} [commit:${shortSha}] [file:${item.path}]`,
      );
    } else if (item.sha) {
      const who = item.authorName ? `by ${item.authorName}` : '';
      const subject = item.title.replace(/^[0-9a-f]{6,}:\s*/i, '');
      lines.push(`- ${subject} ${who} [commit:${shortSha}]`.replace(/\s+/g, ' ').trim());
    } else if (item.path) {
      lines.push(`- **${item.path}** — ${item.excerpt} [file:${item.path}]`);
    }
  }

  return lines.join('\n');
}

export async function answerQuestionWithGrounding(
  ctx: QaContext,
  request: ChatRequest,
  llmSettings: LlmSettings,
  completionFn: LlmCompletionFn = defaultOpenAiCompatibleCompletion,
): Promise<ChatResponse> {
  const evidence = await retrieveEvidence(ctx, request);

  if (evidence.length === 0) {
    return {
      repoId: ctx.repoId,
      question: request.question,
      answer:
        'Insufficient evidence: no matching commits, files, pickaxe symbol changes, or deletion records were found in this repository to answer your question accurately.',
      insufficientEvidence: true,
      mode: 'refusal',
      verification: {
        allValid: false,
        verifiedCount: 0,
        rejectedCount: 0,
        citations: [],
      },
      evidence: [],
    };
  }

  const hasApiKey = llmSettings.apiKey.trim().length > 0;

  if (!hasApiKey) {
    const answer = buildDeterministicGroundedAnswer(request.question, evidence);
    const verification = verifyCitations(answer, ctx);
    return {
      repoId: ctx.repoId,
      question: request.question,
      answer,
      insufficientEvidence: false,
      mode: 'deterministic-fallback',
      verification,
      evidence,
    };
  }

  const evidenceBlock = evidence
    .map((e, i) => `[E${i + 1}] (${e.kind}) ${e.title}\n${e.excerpt}`)
    .join('\n\n');

  const systemPrompt = [
    'You are a helpful, clear Git repository guide.',
    'Answer the user’s question in plain, concise language that is easy to understand—avoid unnecessary jargon and keep responses focused.',
    'Ground every factual claim in the provided repository evidence and include inline citations using ONLY these formats:',
    '  [commit:<shortSha>]',
    '  [file:<repo/relative/path>]',
    '  [commit:<shortSha>:<repo/relative/path>]',
    'Do NOT invent commits, file paths, or behaviors not present in the evidence.',
    'Only reply with "INSUFFICIENT_EVIDENCE:" if the user asks about a specific symbol or file that does not exist anywhere in the provided evidence.',
  ].join('\n');

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemPrompt },
    ...(request.history ?? []).slice(-6).map((h) => ({
      role: h.role,
      content: h.content,
    })),
    {
      role: 'user',
      content: `Question: ${request.question}\n\nRepository Evidence:\n${evidenceBlock}`,
    },
  ];

  const llmRaw = await completionFn(llmSettings, messages);

  if (/^INSUFFICIENT_EVIDENCE\b/i.test(llmRaw.trim())) {
    return {
      repoId: ctx.repoId,
      question: request.question,
      answer: llmRaw.trim(),
      insufficientEvidence: true,
      mode: 'refusal',
      verification: verifyCitations(llmRaw, ctx),
      evidence,
      modelUsed: llmSettings.model,
    };
  }

  const verification = verifyCitations(llmRaw, ctx);

  if (verification.rejectedCount > 0) {
    const rejectedList = verification.citations
      .filter((c) => !c.verified)
      .map((c) => `${c.raw} (${c.reason})`)
      .join('; ');
    return {
      repoId: ctx.repoId,
      question: request.question,
      answer: `Insufficient verified evidence: the generated response failed strict citation verification${rejectedList ? ` (${rejectedList})` : ''}. Refusing to present unverified claims.`,
      insufficientEvidence: true,
      mode: 'refusal',
      verification,
      evidence,
      modelUsed: llmSettings.model,
    };
  }

  // If the LLM gave a helpful answer without hallucinating any citations,
  // attach verified evidence references when it omitted inline tags.
  if (verification.verifiedCount === 0) {
    const refs = evidence
      .slice(0, 3)
      .map((e) =>
        e.sha
          ? `[commit:${e.shortSha ?? e.sha.slice(0, 7)}]`
          : e.path
            ? `[file:${e.path}]`
            : '',
      )
      .filter(Boolean)
      .join(' ');
    const enriched = refs ? `${llmRaw}\n\nSources: ${refs}` : llmRaw;
    return {
      repoId: ctx.repoId,
      question: request.question,
      answer: enriched,
      insufficientEvidence: false,
      mode: 'llm',
      verification: verifyCitations(enriched, ctx),
      evidence,
      modelUsed: llmSettings.model,
    };
  }

  return {
    repoId: ctx.repoId,
    question: request.question,
    answer: llmRaw,
    insufficientEvidence: false,
    mode: 'llm',
    verification,
    evidence,
    modelUsed: llmSettings.model,
  };
}
