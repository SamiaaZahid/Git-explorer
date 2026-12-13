import crypto from 'node:crypto';
import type { AuthorCanonical, AvatarInfo } from '@git-explorer/shared';
import type { RawCommitRecord } from '../git/gitRunner.js';

export function parseGitHubNoreplyUsername(email: string): {
  githubId?: string;
  username?: string;
} {
  const normalized = email.trim().toLowerCase();
  // Format 1: 123456+username@users.noreply.github.com
  const withId = /^(\d+)\+([a-z0-9-]+)@users\.noreply\.github\.com$/i.exec(normalized);
  if (withId) {
    return { githubId: withId[1], username: withId[2] };
  }
  // Format 2: username@users.noreply.github.com
  const withoutId = /^([a-z0-9-]+)@users\.noreply\.github\.com$/i.exec(normalized);
  if (withoutId) {
    return { username: withoutId[1] };
  }
  return {};
}

export function buildAvatarInfo(email: string, githubUsername?: string): AvatarInfo {
  const noreply = parseGitHubNoreplyUsername(email);
  if (noreply.githubId) {
    return {
      url: `https://avatars.githubusercontent.com/u/${noreply.githubId}?v=4`,
      source: 'github-noreply',
      githubUsername: noreply.username,
    };
  }
  if (noreply.username) {
    return {
      url: `https://github.com/${noreply.username}.png?size=128`,
      source: 'github-noreply',
      githubUsername: noreply.username,
    };
  }
  if (githubUsername) {
    return {
      url: `https://github.com/${githubUsername}.png?size=128`,
      source: 'github-api',
      githubUsername,
    };
  }

  const trimmedEmail = email.trim().toLowerCase();
  if (trimmedEmail.includes('@')) {
    const hash = crypto.createHash('md5').update(trimmedEmail).digest('hex');
    return {
      url: `https://www.gravatar.com/avatar/${hash}?d=identicon&s=128`,
      source: 'gravatar',
    };
  }

  return {
    url: '',
    source: 'initials',
  };
}

export function extractGitHubSlug(remoteOrSource: string | null): { owner: string; repo: string } | null {
  if (!remoteOrSource) return null;
  const httpsMatch = /github\.com\/([^/]+)\/([^/.]+?)(?:\.git)?\/?$/i.exec(remoteOrSource);
  if (httpsMatch?.[1] && httpsMatch[2]) {
    return { owner: httpsMatch[1], repo: httpsMatch[2] };
  }
  const sshMatch = /github\.com:([^/]+)\/([^/.]+?)(?:\.git)?$/i.exec(remoteOrSource);
  if (sshMatch?.[1] && sshMatch[2]) {
    return { owner: sshMatch[1], repo: sshMatch[2] };
  }
  return null;
}

export function canonicalizeAuthors(
  commits: RawCommitRecord[],
  githubAuthorLookup?: Map<string, string>,
): {
  authors: AuthorCanonical[];
  commitAuthorIds: Map<string, string>;
} {
  // Union-find style grouping by normalized email and normalized name
  type Bucket = {
    id: string;
    names: Map<string, number>;
    emails: Map<string, number>;
    aliases: Map<string, { name: string; email: string }>;
    commitCount: number;
    additions: number;
    deletions: number;
    firstCommitAt: string;
    lastCommitAt: string;
    githubUsername?: string;
  };

  const emailToBucket = new Map<string, Bucket>();
  const nameToBucket = new Map<string, Bucket>();
  const buckets: Bucket[] = [];
  const commitAuthorIds = new Map<string, string>();

  const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');
  const normalizeEmail = (email: string) => email.trim().toLowerCase();

  for (const commit of commits) {
    const normEmail = normalizeEmail(commit.authorEmail);
    const normName = normalizeName(commit.authorName);
    const noreply = parseGitHubNoreplyUsername(normEmail);
    const ghUser = noreply.username ?? githubAuthorLookup?.get(commit.sha);

    let bucket =
      (normEmail ? emailToBucket.get(normEmail) : undefined) ??
      (normName && normName !== 'unknown' ? nameToBucket.get(normName) : undefined);

    if (!bucket) {
      const id = crypto
        .createHash('sha1')
        .update(normEmail || normName || commit.sha)
        .digest('hex')
        .slice(0, 12);
      bucket = {
        id,
        names: new Map(),
        emails: new Map(),
        aliases: new Map(),
        commitCount: 0,
        additions: 0,
        deletions: 0,
        firstCommitAt: commit.authoredAt,
        lastCommitAt: commit.authoredAt,
        githubUsername: ghUser,
      };
      buckets.push(bucket);
    }

    if (normEmail) emailToBucket.set(normEmail, bucket);
    if (normName && normName !== 'unknown') nameToBucket.set(normName, bucket);
    if (!bucket.githubUsername && ghUser) bucket.githubUsername = ghUser;

    const displayName = commit.authorName.trim() || 'Unknown';
    const displayEmail = commit.authorEmail.trim();
    bucket.names.set(displayName, (bucket.names.get(displayName) ?? 0) + 1);
    if (displayEmail) {
      bucket.emails.set(displayEmail, (bucket.emails.get(displayEmail) ?? 0) + 1);
    }
    bucket.aliases.set(`${displayName}<${displayEmail}>`, {
      name: displayName,
      email: displayEmail,
    });

    bucket.commitCount += 1;
    bucket.additions += commit.additions;
    bucket.deletions += commit.deletions;

    if (commit.authoredAt && (!bucket.firstCommitAt || commit.authoredAt < bucket.firstCommitAt)) {
      bucket.firstCommitAt = commit.authoredAt;
    }
    if (commit.authoredAt && (!bucket.lastCommitAt || commit.authoredAt > bucket.lastCommitAt)) {
      bucket.lastCommitAt = commit.authoredAt;
    }

    commitAuthorIds.set(commit.sha, bucket.id);
  }

  const authors: AuthorCanonical[] = buckets
    .map((b) => {
      const primaryName =
        [...b.names.entries()].sort((a, bCount) => bCount[1] - a[1])[0]?.[0] ?? 'Unknown';
      const primaryEmail =
        [...b.emails.entries()]
          .sort((a, bCount) => {
            // Prefer non-noreply email as primary display if counts tie, else most frequent
            const aNoreply = a[0].includes('users.noreply.github.com') ? 1 : 0;
            const bNoreply = bCount[0].includes('users.noreply.github.com') ? 1 : 0;
            if (bCount[1] !== a[1]) return bCount[1] - a[1];
            return aNoreply - bNoreply;
          })[0]?.[0] ?? '';

      // Prefer any noreply email for GitHub avatar resolution if primary isn't noreply
      const anyNoreplyEmail = [...b.emails.keys()].find((e) =>
        e.toLowerCase().includes('users.noreply.github.com'),
      );
      const avatar = buildAvatarInfo(anyNoreplyEmail ?? primaryEmail, b.githubUsername);

      return {
        id: b.id,
        name: primaryName,
        primaryEmail,
        aliases: [...b.aliases.values()],
        avatar,
        commitCount: b.commitCount,
        additions: b.additions,
        deletions: b.deletions,
        firstCommitAt: b.firstCommitAt,
        lastCommitAt: b.lastCommitAt,
      };
    })
    .sort((a, b) => b.commitCount - a.commitCount);

  return { authors, commitAuthorIds };
}

export async function tryResolveGitHubCommitAuthors(
  remoteUrl: string | null,
  shas: string[],
  timeoutMs = 2500,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const slug = extractGitHubSlug(remoteUrl);
  if (!slug || shas.length === 0) return map;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(
      `https://api.github.com/repos/${slug.owner}/${slug.repo}/commits?per_page=30`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'git-history-explorer',
        },
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!resp.ok) return map;
    const data = (await resp.json()) as Array<{
      sha?: string;
      author?: { login?: string } | null;
    }>;
    if (Array.isArray(data)) {
      for (const item of data) {
        if (item.sha && item.author?.login) {
          map.set(item.sha, item.author.login);
        }
      }
    }
  } catch {
    // Graceful fallback when offline / rate-limited
  }

  return map;
}
