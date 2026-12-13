import { StickyServicesStack, type WorkspaceFeatureCard } from './StickyServicesStack';

const WORKSPACE_CARDS: WorkspaceFeatureCard[] = [
  {
    index: '01',
    tag: 'HISTORY',
    title: 'Interactive commit lanes & diff inspector',
    summary:
      'Follow branches, merges, and hotfixes along an SVG lane graph paired with compact commit pills. Step through history with j/k and open full line-by-line diffs.',
    bullets: [
      'Keyboard-driven j / k navigation across commits',
      'Expandable line-by-line diff tables with add/del gutters',
      'Streaming commit explanations with verified file & SHA chips',
    ],
    accent: '#7fd0d9',
    preview: (
      <div className="flex h-full flex-col justify-between rounded-lg border border-white/10 bg-[#1a1a18] p-3 text-[11px]">
        <div className="flex items-center justify-between border-b border-white/10 pb-2 text-white/55">
          <span className="font-mono">main · 412 commits</span>
          <span className="rounded bg-[#7fd0d9]/15 px-2 py-0.5 text-[10px] text-[#7fd0d9]">
            j / k
          </span>
        </div>
        <div className="my-2 space-y-1.5 font-mono">
          {[
            { sha: '9f3a21c', msg: 'feat(router): normalize trailing slash', lane: '#7fd0d9', active: true },
            { sha: '4c81e0b', msg: 'fix(parser): guard empty diff hunk', lane: '#7fd99a', active: false },
            { sha: '1d04a72', msg: 'merge pull request #184 from/cache', lane: '#f7d35f', active: false },
            { sha: '8b22c19', msg: 'refactor(graph): deterministic lane colors', lane: '#6daafb', active: false },
          ].map((row) => (
            <div
              key={row.sha}
              className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 ${
                row.active ? 'bg-white/10 text-white' : 'text-white/60'
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.lane }} />
              <span className="text-[#7fd0d9]">{row.sha}</span>
              <span className="truncate font-sans text-[11px]">{row.msg}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-white/10 pt-2 font-mono text-[10px] text-white/45">
          <span>+142 / -38 lines</span>
          <span className="text-[#7fd99a]">diff verified</span>
        </div>
      </div>
    ),
  },
  {
    index: '02',
    tag: 'MODULES',
    title: 'Static import map & downstream impact',
    summary:
      'Parse TypeScript, JavaScript, Python, and Java imports into a pannable dependency graph. Highlight circular references and inspect every file affected by a change.',
    bullets: [
      'Pannable & zoomable dot-grid dependency canvas',
      'Depth-ranked blast radius view for any selected file',
      'Dashed cycle indicators & edge specifier popovers',
    ],
    accent: '#7fd99a',
    preview: (
      <div className="relative flex h-full items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#141413] p-4">
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px)',
            backgroundSize: '16px 16px',
          }}
        />
        <svg className="relative z-10 h-full w-full" viewBox="0 0 420 200" fill="none">
          <path d="M95 55 C150 55, 155 100, 210 100" stroke="#7fd0d9" strokeWidth="1.5" />
          <path d="M95 145 C150 145, 155 100, 210 100" stroke="#7fd99a" strokeWidth="1.5" />
          <path d="M210 100 C275 100, 275 60, 330 60" stroke="#f7d35f" strokeWidth="1.5" strokeDasharray="4 4" />
          <path d="M210 100 C275 100, 275 145, 330 145" stroke="#6daafb" strokeWidth="1.5" />
          {[
            { x: 20, y: 38, label: 'src/app.ts', color: '#7fd0d9' },
            { x: 20, y: 128, label: 'src/cli.ts', color: '#7fd99a' },
            { x: 165, y: 82, label: 'core/engine.ts', color: '#e9e4da' },
            { x: 290, y: 42, label: 'graph/cycle.ts', color: '#f7d35f' },
            { x: 290, y: 128, label: 'store/index.ts', color: '#6daafb' },
          ].map((n) => (
            <g key={n.label} transform={`translate(${n.x}, ${n.y})`}>
              <rect width="108" height="34" rx="7" fill="#1e1e1c" stroke="rgba(255,255,255,0.16)" />
              <circle cx="14" cy="17" r="3.5" fill={n.color} />
              <text x="24" y="21" fill="#e9e4da" fontSize="10" fontFamily="monospace">
                {n.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    ),
  },
  {
    index: '03',
    tag: 'INSIGHTS',
    title: 'Churn hotspots, coupled files & guided onboarding',
    summary:
      'Locate where edits pile up, uncover files that routinely change together, and follow a three-stage reading order from entry points down to core internals.',
    bullets: [
      '01 Where change concentrates (hotspot churn bars)',
      '02 What moves together (Jaccard co-change pairs)',
      '03 A route in, from the outside (3-stage onboarding)',
    ],
    accent: '#f7d35f',
    preview: (
      <div className="grid h-full grid-cols-3 gap-2.5 rounded-lg border border-white/10 bg-[#1a1a18] p-3 text-[10px]">
        <div className="rounded-md border border-white/10 bg-white/[0.03] p-2.5">
          <div className="font-mono text-[#7fd0d9]">01 START HERE</div>
          <div className="mt-2 space-y-1.5 font-mono text-white/75">
            <div className="rounded bg-white/5 px-1.5 py-1">src/index.ts</div>
            <div className="rounded bg-white/5 px-1.5 py-1">src/app.ts</div>
          </div>
        </div>
        <div className="rounded-md border border-white/10 bg-white/[0.03] p-2.5">
          <div className="font-mono text-[#f7d35f]">02 FOLLOW IMPORTS</div>
          <div className="mt-2 space-y-1.5 font-mono text-white/75">
            <div className="rounded bg-white/5 px-1.5 py-1">core/router.ts</div>
            <div className="rounded bg-white/5 px-1.5 py-1">core/cache.ts</div>
          </div>
        </div>
        <div className="rounded-md border border-white/10 bg-white/[0.03] p-2.5">
          <div className="font-mono text-[#7fd99a]">03 GO DEEPER</div>
          <div className="mt-2 space-y-1.5 font-mono text-white/75">
            <div className="rounded bg-white/5 px-1.5 py-1">git/diffParser.ts</div>
            <div className="rounded bg-white/5 px-1.5 py-1">llm/qaService.ts</div>
          </div>
        </div>
      </div>
    ),
  },
  {
    index: '04',
    tag: 'ASK WITH RECEIPTS',
    title: 'Grounded Q&A with verified commit citations',
    summary:
      'Press / anywhere to open the floating dock. Ask about the repository, a commit, a module, or a release range — every claim links to real commits and files.',
    bullets: [
      'Scope tabs: Repository, Commit, Module, and Range',
      'Hoverable citation tooltips backed by git evidence',
      'Strict verification rejects ungrounded references',
    ],
    accent: '#6daafb',
    preview: (
      <div className="flex h-full flex-col justify-between rounded-lg border border-white/10 bg-[#1a1a18] p-3 text-[11px]">
        <div className="space-y-2">
          <div className="ml-auto max-w-[78%] rounded-lg bg-[#7fd0d9]/15 px-3 py-1.5 text-white/90">
            Why was the cache layer rewritten?
          </div>
          <div className="max-w-[90%] rounded-lg border border-white/10 bg-white/[0.03] p-2.5 text-white/80">
            <span>Switched to content-addressed keys in </span>
            <span className="rounded bg-[#7fd0d9]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#7fd0d9]">
              9f3a21c
            </span>
            <span> to prevent stale branch reads across </span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/85">
              src/cache.ts
            </span>
            <span>.</span>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5 font-mono text-[10px] text-white/45">
          <span>Scope: Repository</span>
          <span className="text-[#7fd99a]">2/2 citations verified</span>
        </div>
      </div>
    ),
  },
  {
    index: '05',
    tag: 'SEARCH',
    title: 'Instant command palette & git pickaxe search',
    summary:
      'Hit ⌘K to search commits, files, authors, and code diffs. Toggle pickaxe mode to find the exact commit that introduced or removed any symbol.',
    bullets: [
      'MiniSearch full-text commit & path indexing',
      'Git -S pickaxe search for symbol provenance',
      'Direct jump to commit inspector or module view',
    ],
    accent: '#7fd0d9',
    preview: (
      <div className="flex h-full flex-col rounded-lg border border-white/10 bg-[#1a1a18] p-3 font-mono text-[11px]">
        <div className="flex items-center justify-between border-b border-white/10 pb-2 text-white/80">
          <span>&gt; rateLimiter</span>
          <span className="rounded border border-[#7fd0d9]/40 bg-[#7fd0d9]/10 px-1.5 py-0.5 text-[10px] text-[#7fd0d9]">
            Pickaxe -S
          </span>
        </div>
        <div className="mt-2 space-y-1.5 text-white/70">
          <div className="flex items-center justify-between rounded bg-white/10 px-2 py-1.5 text-white">
            <span>a81d90f · add token bucket limiter</span>
            <span className="text-[10px] text-white/45">middleware/rate.ts</span>
          </div>
          <div className="flex items-center justify-between rounded px-2 py-1.5">
            <span>3e12b40 · tune burst window to 60s</span>
            <span className="text-[10px] text-white/45">middleware/rate.ts</span>
          </div>
        </div>
      </div>
    ),
  },
  {
    index: '06',
    tag: 'RANGE SUMMARY',
    title: 'Release & branch-to-branch narratives',
    summary:
      'Compare any two refs, tags, or SHAs to compute author rankings, top touched files, churn stats, and an instant narrative briefing.',
    bullets: [
      'Compare tags, branches, or arbitrary SHAs',
      'Author & file impact breakdown',
      'LLM narrative with deterministic fallback',
    ],
    accent: '#7fd99a',
    preview: (
      <div className="flex h-full flex-col justify-between rounded-lg border border-white/10 bg-[#1a1a18] p-3 text-[11px]">
        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span className="rounded bg-white/10 px-2 py-1 text-white">v2.1.0</span>
          <span className="text-white/40">→</span>
          <span className="rounded bg-[#7fd0d9]/15 px-2 py-1 text-[#7fd0d9]">HEAD</span>
        </div>
        <div className="grid grid-cols-3 gap-2 font-mono">
          <div className="rounded bg-white/[0.04] p-2">
            <div className="text-[9px] text-white/45">COMMITS</div>
            <div className="text-[14px] font-semibold text-white">48</div>
          </div>
          <div className="rounded bg-white/[0.04] p-2">
            <div className="text-[9px] text-white/45">FILES</div>
            <div className="text-[14px] font-semibold text-white">63</div>
          </div>
          <div className="rounded bg-white/[0.04] p-2">
            <div className="text-[9px] text-white/45">AUTHORS</div>
            <div className="text-[14px] font-semibold text-white">7</div>
          </div>
        </div>
        <div className="rounded border border-white/10 bg-white/[0.02] p-2 text-[10px] text-white/70">
          Focused on streaming diff parser stability and dependency graph caching.
        </div>
      </div>
    ),
  },
  {
    index: '07',
    tag: 'SETTINGS',
    title: 'Bring any OpenAI-compatible model or run local',
    summary:
      'Configure your base URL, model, and API key at runtime without restarting the server—or leave it blank for fast deterministic analysis.',
    bullets: [
      'Runtime override for OpenAI, Ollama, or OpenRouter',
      'API keys stay masked in server responses',
      'One-click reset to environment defaults',
    ],
    accent: '#ff7e8b',
    preview: (
      <div className="flex h-full flex-col justify-between rounded-lg border border-white/10 bg-[#1a1a18] p-3 font-mono text-[10px]">
        <div className="space-y-2">
          <div>
            <div className="text-white/45">BASE URL</div>
            <div className="mt-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-white/85">
              https://api.openai.com/v1
            </div>
          </div>
          <div>
            <div className="text-white/45">MODEL</div>
            <div className="mt-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-white/85">
              gpt-4o-mini
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between text-white/50">
          <span>Source: runtime-override</span>
          <span className="rounded bg-[#7fd99a]/15 px-2 py-0.5 text-[#7fd99a]">Connected</span>
        </div>
      </div>
    ),
  },
];

export function LandingFeatures() {
  return (
    <section id="workspace-tour" className="relative mx-auto max-w-[1160px] px-5 py-24 md:px-8">
      <div className="mb-12 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#7fd0d9]">
            02 / THE WORKSPACE
          </div>
          <h2 className="mt-2 text-[32px] font-semibold leading-[1.1] tracking-[-0.03em] text-white md:text-[42px]">
            Seven views into your codebase
          </h2>
        </div>
        <p className="max-w-[380px] text-[14px] leading-[21px] text-white/60">
          Computed directly from your local bare git mirror—every metric, edge, and answer is
          anchored to real repository history.
        </p>
      </div>

      <StickyServicesStack cards={WORKSPACE_CARDS} />
    </section>
  );
}
