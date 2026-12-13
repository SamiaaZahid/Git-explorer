import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  DependencyEdge,
  DependencyGraph,
  DependencyLanguage,
  DependencyNode,
} from '@git-explorer/shared';
import { readFileAtRef } from '../git/gitRunner.js';

interface TsConfigInfo {
  dir: string;
  baseUrl?: string;
  paths: Record<string, string[]>;
}

const JS_TS_EXTS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];

export function detectLanguage(filePath: string): DependencyLanguage {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.mts') || lower.endsWith('.cts')) {
    return 'typescript';
  }
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return 'javascript';
  }
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.java')) return 'java';
  return 'other';
}

export function stripJsonCommentsAndTrailingCommas(raw: string): string {
  // Remove /* ... */ and // ... comments outside strings, then trailing commas
  let out = '';
  let inString = false;
  let escaped = false;
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i]!;
    const next = raw[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < raw.length && raw[i] !== '\n') i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out.replace(/,\s*([}\]])/g, '$1');
}

function parseTsConfig(raw: string, configPath: string): TsConfigInfo | null {
  try {
    const cleaned = stripJsonCommentsAndTrailingCommas(raw);
    const parsed = JSON.parse(cleaned) as {
      compilerOptions?: {
        baseUrl?: string;
        paths?: Record<string, string[]>;
      };
    };
    const dir = path.posix.dirname(configPath);
    return {
      dir: dir === '.' ? '' : dir,
      baseUrl: parsed.compilerOptions?.baseUrl,
      paths: parsed.compilerOptions?.paths ?? {},
    };
  } catch {
    return null;
  }
}

export function extractJsTsImports(content: string): Array<{
  specifier: string;
  kind: 'import' | 'require' | 'dynamic-import' | 're-export';
}> {
  const results: Array<{
    specifier: string;
    kind: 'import' | 'require' | 'dynamic-import' | 're-export';
  }> = [];

  // Strip block and line comments naively for import extraction
  const cleaned = content
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  const addMatch = (
    specifier: string | undefined,
    kind: 'import' | 'require' | 'dynamic-import' | 're-export',
  ) => {
    if (specifier && specifier.trim()) {
      results.push({ specifier: specifier.trim(), kind });
    }
  };

  // import ... from 'x' or import 'x'
  const importFromRe = /\bimport\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  for (const m of cleaned.matchAll(importFromRe)) {
    addMatch(m[1], 'import');
  }

  // export ... from 'x'
  const exportFromRe = /\bexport\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g;
  for (const m of cleaned.matchAll(exportFromRe)) {
    addMatch(m[1], 're-export');
  }

  // require('x')
  const requireRe = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of cleaned.matchAll(requireRe)) {
    addMatch(m[1], 'require');
  }

  // import('x')
  const dynamicImportRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of cleaned.matchAll(dynamicImportRe)) {
    addMatch(m[1], 'dynamic-import');
  }

  return results;
}

export function extractPythonImports(content: string): Array<{
  moduleSpec: string;
  isRelative: boolean;
  level: number;
  importedNames: string[];
}> {
  const results: Array<{
    moduleSpec: string;
    isRelative: boolean;
    level: number;
    importedNames: string[];
  }> = [];

  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;

    const fromMatch = /^from\s+(\.*)([a-zA-Z0-9_.]*)\s+import\s+(.+)$/.exec(line);
    if (fromMatch) {
      const dots = fromMatch[1] ?? '';
      const mod = fromMatch[2] ?? '';
      const namesRaw = fromMatch[3] ?? '';
      const importedNames = namesRaw
        .replace(/[()]/g, '')
        .split(',')
        .map((n) => n.trim().split(/\s+as\s+/)[0]?.trim() ?? '')
        .filter((n) => n && n !== '*');

      results.push({
        moduleSpec: `${dots}${mod}`,
        isRelative: dots.length > 0,
        level: dots.length,
        importedNames,
      });
      continue;
    }

    const importMatch = /^import\s+(.+)$/.exec(line);
    if (importMatch) {
      const mods = (importMatch[1] ?? '')
        .split(',')
        .map((m) => m.trim().split(/\s+as\s+/)[0]?.trim() ?? '')
        .filter(Boolean);
      for (const mod of mods) {
        results.push({
          moduleSpec: mod,
          isRelative: false,
          level: 0,
          importedNames: [],
        });
      }
    }
  }

  return results;
}

export function extractJavaMetadata(content: string): {
  packageName: string;
  imports: Array<{ fqn: string; isWildcard: boolean }>;
} {
  let packageName = '';
  const pkgMatch = /^\s*package\s+([a-zA-Z0-9_.]+)\s*;/m.exec(content);
  if (pkgMatch?.[1]) {
    packageName = pkgMatch[1];
  }

  const imports: Array<{ fqn: string; isWildcard: boolean }> = [];
  const importRe = /^\s*import\s+(?:static\s+)?([a-zA-Z0-9_.*]+)\s*;/gm;
  for (const m of content.matchAll(importRe)) {
    const raw = m[1];
    if (!raw) continue;
    const isWildcard = raw.endsWith('.*');
    imports.push({
      fqn: isWildcard ? raw.slice(0, -2) : raw,
      isWildcard,
    });
  }

  return { packageName, imports };
}

function normalizePosix(p: string): string {
  return path.posix.normalize(p).replace(/^\.\//, '');
}

function resolveCandidateFile(candidateBase: string, fileSet: Set<string>): string | null {
  const norm = normalizePosix(candidateBase);
  if (fileSet.has(norm)) return norm;

  // Handle TS ESM imports like `./foo.js` -> `./foo.ts` / `./foo.tsx`
  if (norm.endsWith('.js') || norm.endsWith('.jsx') || norm.endsWith('.mjs') || norm.endsWith('.cjs')) {
    const stem = norm.replace(/\.(jsx?|mjs|cjs)$/, '');
    for (const ext of ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx']) {
      if (fileSet.has(`${stem}${ext}`)) return `${stem}${ext}`;
    }
  }

  for (const ext of JS_TS_EXTS) {
    if (fileSet.has(`${norm}${ext}`)) return `${norm}${ext}`;
  }

  for (const ext of JS_TS_EXTS) {
    if (fileSet.has(`${norm}/index${ext}`)) return `${norm}/index${ext}`;
  }

  return null;
}

function resolveJsTsSpecifier(
  sourceFile: string,
  specifier: string,
  fileSet: Set<string>,
  tsConfigs: TsConfigInfo[],
  workspacePackages: Map<string, string>,
): string | null {
  const sourceDir = path.posix.dirname(sourceFile);

  // 1. Relative path
  if (specifier.startsWith('.')) {
    const joined = sourceDir === '.' ? specifier : path.posix.join(sourceDir, specifier);
    return resolveCandidateFile(joined, fileSet);
  }

  // 2. Nearest tsconfig paths / baseUrl
  const applicableConfigs = tsConfigs
    .filter((cfg) => cfg.dir === '' || sourceFile.startsWith(`${cfg.dir}/`))
    .sort((a, b) => b.dir.length - a.dir.length);

  for (const cfg of applicableConfigs) {
    const baseDir = cfg.baseUrl
      ? normalizePosix(cfg.dir ? path.posix.join(cfg.dir, cfg.baseUrl) : cfg.baseUrl)
      : cfg.dir;

    for (const [pattern, targets] of Object.entries(cfg.paths)) {
      if (pattern.includes('*')) {
        const [prefix, suffix] = pattern.split('*');
        if (
          prefix !== undefined &&
          suffix !== undefined &&
          specifier.startsWith(prefix) &&
          specifier.endsWith(suffix)
        ) {
          const captured = specifier.slice(prefix.length, specifier.length - suffix.length);
          for (const targetPattern of targets) {
            const replaced = targetPattern.replace('*', captured);
            const candidate = baseDir && baseDir !== '.'
              ? path.posix.join(baseDir, replaced)
              : replaced;
            const resolved = resolveCandidateFile(candidate, fileSet);
            if (resolved) return resolved;
          }
        }
      } else if (specifier === pattern) {
        for (const target of targets) {
          const candidate = baseDir && baseDir !== '.'
            ? path.posix.join(baseDir, target)
            : target;
          const resolved = resolveCandidateFile(candidate, fileSet);
          if (resolved) return resolved;
        }
      }
    }

    if (cfg.baseUrl) {
      const candidate = baseDir && baseDir !== '.' ? path.posix.join(baseDir, specifier) : specifier;
      const resolved = resolveCandidateFile(candidate, fileSet);
      if (resolved) return resolved;
    }
  }

  // 3. Monorepo workspace package name
  const wsEntry = workspacePackages.get(specifier);
  if (wsEntry && fileSet.has(wsEntry)) {
    return wsEntry;
  }

  return null;
}

function resolvePythonImport(
  sourceFile: string,
  imp: { moduleSpec: string; isRelative: boolean; level: number; importedNames: string[] },
  fileSet: Set<string>,
): string | null {
  const tryModulePath = (baseParts: string[]): string | null => {
    const rel = baseParts.filter(Boolean).join('/');
    if (!rel) return null;
    if (fileSet.has(`${rel}.py`)) return `${rel}.py`;
    if (fileSet.has(`${rel}/__init__.py`)) return `${rel}/__init__.py`;
    if (fileSet.has(`src/${rel}.py`)) return `src/${rel}.py`;
    if (fileSet.has(`src/${rel}/__init__.py`)) return `src/${rel}/__init__.py`;
    return null;
  };

  if (imp.isRelative) {
    const dir = path.posix.dirname(sourceFile);
    let baseParts = dir === '.' ? [] : dir.split('/');
    const pops = Math.max(0, imp.level - 1);
    baseParts = baseParts.slice(0, Math.max(0, baseParts.length - pops));
    const modRemainder = imp.moduleSpec.slice(imp.level);
    const modParts = modRemainder ? modRemainder.split('.').filter(Boolean) : [];
    const direct = tryModulePath([...baseParts, ...modParts]);
    if (direct) return direct;

    for (const name of imp.importedNames) {
      const sub = tryModulePath([...baseParts, ...modParts, name]);
      if (sub) return sub;
    }
    return null;
  }

  const parts = imp.moduleSpec.split('.').filter(Boolean);
  const direct = tryModulePath(parts);
  if (direct) return direct;
  for (const name of imp.importedNames) {
    const sub = tryModulePath([...parts, name]);
    if (sub) return sub;
  }
  return null;
}

async function readRepoTextFile(repoPath: string, filePath: string): Promise<string | null> {
  const diskPath = path.join(repoPath, filePath);
  try {
    const stat = await fs.stat(diskPath);
    if (stat.isFile() && stat.size <= 512 * 1024) {
      return await fs.readFile(diskPath, 'utf8');
    }
  } catch {
    // Fallback to git object at HEAD (e.g. bare repo or un-checked-out worktree)
  }
  return await readFileAtRef(repoPath, 'HEAD', filePath);
}

export async function buildDependencyGraph(
  repoId: string,
  repoPath: string,
  trackedFilesAtHead: string[],
  fileCommitCounts: Map<string, number>,
): Promise<DependencyGraph> {
  const fileSet = new Set(trackedFilesAtHead);

  // Load tsconfig.json files
  const tsConfigs: TsConfigInfo[] = [];
  const tsconfigPaths = trackedFilesAtHead.filter(
    (f) => f === 'tsconfig.json' || f.endsWith('/tsconfig.json') || f.endsWith('tsconfig.base.json'),
  );
  for (const cfgPath of tsconfigPaths) {
    const raw = await readRepoTextFile(repoPath, cfgPath);
    if (!raw) continue;
    const parsed = parseTsConfig(raw, cfgPath);
    if (parsed) tsConfigs.push(parsed);
  }
  const tsconfigAliasesUsed = tsConfigs.some(
    (c) => Object.keys(c.paths).length > 0 || Boolean(c.baseUrl),
  );

  // Load workspace package.json mappings
  const workspacePackages = new Map<string, string>();
  const pkgJsonPaths = trackedFilesAtHead.filter(
    (f) => f === 'package.json' || f.endsWith('/package.json'),
  );
  for (const pkgPath of pkgJsonPaths) {
    const raw = await readRepoTextFile(repoPath, pkgPath);
    if (!raw) continue;
    try {
      const pkg = JSON.parse(raw) as {
        name?: string;
        main?: string;
        exports?: Record<string, unknown> | string;
      };
      if (!pkg.name) continue;
      const pkgDir = path.posix.dirname(pkgPath);
      const candidates = [
        typeof pkg.exports === 'object' && pkg.exports !== null && '.' in pkg.exports
          ? typeof (pkg.exports as Record<string, unknown>)['.'] === 'object'
            ? ((pkg.exports as Record<string, Record<string, string>>)['.']?.import ??
              (pkg.exports as Record<string, Record<string, string>>)['.']?.default)
            : ((pkg.exports as Record<string, string>)['.'])
          : undefined,
        pkg.main,
        'src/index.ts',
        'src/index.tsx',
        'src/index.js',
        'index.ts',
        'index.js',
      ].filter((x): x is string => typeof x === 'string');

      for (const c of candidates) {
        const joined = pkgDir === '.' ? normalizePosix(c) : normalizePosix(path.posix.join(pkgDir, c));
        const resolved = resolveCandidateFile(joined, fileSet);
        if (resolved) {
          workspacePackages.set(pkg.name, resolved);
          break;
        }
      }
    } catch {
      // ignore invalid package.json
    }
  }

  const codeFiles = trackedFilesAtHead.filter((f) => detectLanguage(f) !== 'other');
  const contents = new Map<string, string>();
  await Promise.all(
    codeFiles.map(async (f) => {
      const text = await readRepoTextFile(repoPath, f);
      if (text !== null) contents.set(f, text);
    }),
  );

  // Pre-index Java classes by FQN and package
  const javaClassToFile = new Map<string, string>();
  const javaPkgToFiles = new Map<string, string[]>();
  const javaMetaByFile = new Map<string, ReturnType<typeof extractJavaMetadata>>();

  for (const f of codeFiles) {
    if (detectLanguage(f) !== 'java') continue;
    const text = contents.get(f);
    if (!text) continue;
    const meta = extractJavaMetadata(text);
    javaMetaByFile.set(f, meta);
    const className = path.posix.basename(f, '.java');
    const fqn = meta.packageName ? `${meta.packageName}.${className}` : className;
    javaClassToFile.set(fqn, f);
    if (meta.packageName) {
      const list = javaPkgToFiles.get(meta.packageName) ?? [];
      list.push(f);
      javaPkgToFiles.set(meta.packageName, list);
    }
  }

  const edges: DependencyEdge[] = [];
  const edgeDedupe = new Set<string>();
  const unresolvedSpecifiers: Array<{ source: string; specifier: string }> = [];
  const inDegree = new Map<string, number>();
  const outDegree = new Map<string, number>();

  const addEdge = (edge: DependencyEdge) => {
    const key = `${edge.source}->${edge.target}:${edge.specifier}`;
    if (edgeDedupe.has(key) || edge.source === edge.target) return;
    edgeDedupe.add(key);
    edges.push(edge);
    outDegree.set(edge.source, (outDegree.get(edge.source) ?? 0) + 1);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  };

  for (const source of codeFiles) {
    const lang = detectLanguage(source);
    const text = contents.get(source);
    if (!text) continue;

    if (lang === 'typescript' || lang === 'javascript') {
      const imports = extractJsTsImports(text);
      for (const imp of imports) {
        const target = resolveJsTsSpecifier(
          source,
          imp.specifier,
          fileSet,
          tsConfigs,
          workspacePackages,
        );
        if (target) {
          addEdge({
            source,
            target,
            specifier: imp.specifier,
            kind: imp.kind,
            resolved: true,
          });
        } else {
          unresolvedSpecifiers.push({ source, specifier: imp.specifier });
        }
      }
    } else if (lang === 'python') {
      const imports = extractPythonImports(text);
      for (const imp of imports) {
        const target = resolvePythonImport(source, imp, fileSet);
        if (target) {
          addEdge({
            source,
            target,
            specifier: imp.moduleSpec,
            kind: 'python-import',
            resolved: true,
          });
        } else {
          unresolvedSpecifiers.push({ source, specifier: imp.moduleSpec });
        }
      }
    } else if (lang === 'java') {
      const meta = javaMetaByFile.get(source);
      if (!meta) continue;
      for (const imp of meta.imports) {
        if (imp.isWildcard) {
          const targets = javaPkgToFiles.get(imp.fqn) ?? [];
          if (targets.length === 0) {
            unresolvedSpecifiers.push({ source, specifier: `${imp.fqn}.*` });
          } else {
            for (const target of targets) {
              addEdge({
                source,
                target,
                specifier: `${imp.fqn}.*`,
                kind: 'java-import',
                resolved: true,
              });
            }
          }
        } else {
          // Match exact class FQN or static member (pkg.Class.member -> pkg.Class)
          const parentFqn = imp.fqn.split('.').slice(0, -1).join('.');
          const target = javaClassToFile.get(imp.fqn) ?? javaClassToFile.get(parentFqn);
          if (target) {
            addEdge({
              source,
              target,
              specifier: imp.fqn,
              kind: 'java-import',
              resolved: true,
            });
          } else {
            unresolvedSpecifiers.push({ source, specifier: imp.fqn });
          }
        }
      }
    }
  }

  const nodes: DependencyNode[] = codeFiles.map((f) => ({
    id: f,
    path: f,
    language: detectLanguage(f),
    inDegree: inDegree.get(f) ?? 0,
    outDegree: outDegree.get(f) ?? 0,
    existsAtHead: true,
    commitCount: fileCommitCounts.get(f) ?? 0,
  }));

  return {
    repoId,
    generatedAt: new Date().toISOString(),
    nodes,
    edges,
    unresolvedSpecifiers,
    tsconfigAliasesUsed,
  };
}
