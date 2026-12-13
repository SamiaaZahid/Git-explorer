import { scrollToTopSmooth } from '../lib/motion';
import { DotMatrixWordmark } from './DotMatrixWordmark';
import { Logo } from './Logo';

interface HalftoneWordmarkFooterProps {
  preset?: 'night';
  onTryDemo?: () => void;
  onOpenSettings?: () => void;
}

export function HalftoneWordmarkFooter({
  preset = 'night',
  onTryDemo,
  onOpenSettings,
}: HalftoneWordmarkFooterProps) {
  const background = preset === 'night' ? '#090b0d' : '#090b0d';

  const handleBackToTop = () => {
    scrollToTopSmooth();
  };

  return (
    <footer
      className="grain relative overflow-hidden border-t border-white/10 pt-16 text-[#e9e4da]"
      style={{ backgroundColor: background }}
    >
      <div className="mx-auto max-w-[1160px] px-5 md:px-8">
        <div className="grid gap-10 pb-14 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-2.5 text-white">
              <Logo size={20} />
              <span className="text-[15px] font-semibold tracking-[-0.02em]">
                Git History Explorer
              </span>
            </div>
            <p className="mt-3 max-w-[340px] text-[13px] leading-[20px] text-white/55">
              Explore commit lanes, import graphs, and repository Q&amp;A grounded in verifiable
              git evidence.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-6 text-[13px] md:col-span-5">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/40">
                Product
              </div>
              <ul className="mt-3 space-y-2 text-white/70">
                <li>
                  <a href="#workspace-tour" className="transition-colors hover:text-white">
                    Workspace
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onTryDemo}
                    className="transition-colors hover:text-white"
                  >
                    Demo repo
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="transition-colors hover:text-white"
                  >
                    LLM Settings
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/40">
                Source
              </div>
              <ul className="mt-3 space-y-2 text-white/70">
                <li>
                  <a
                    href="https://github.com/expressjs/express"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    expressjs/express
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/pallets/flask"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    pallets/flask
                  </a>
                </li>
                <li>
                  <a
                    href="https://github.com/vitejs/vite"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    vitejs/vite
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/40">
                Docs
              </div>
              <ul className="mt-3 space-y-2 text-white/70">
                <li>
                  <span className="text-white/60">j / k navigation</span>
                </li>
                <li>
                  <span className="text-white/60">⌘K search</span>
                </li>
                <li>
                  <span className="text-white/60">/ ask with receipts</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex items-start md:col-span-2 md:justify-end">
            <button
              type="button"
              onClick={handleBackToTop}
              className="press rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 font-mono text-[12px] text-white/80 hover:border-white/30 hover:text-white"
            >
              Back to top ↑
            </button>
          </div>
        </div>
      </div>

      {/* Massive bottom-clipped dot-matrix wordmark canvas */}
      <div className="relative w-full overflow-hidden" style={{ backgroundColor: background }}>
        <DotMatrixWordmark
          lines={['Git history', 'explorer']}
          backgroundColor={background}
          dotColor="#e8e4d8"
          accentColor="#5fd8e8"
          holeRadius={12}
          spread={2.4}
          dotGap={2}
          dotSize={1.6}
          clipBottom={0.14}
        />
      </div>
    </footer>
  );
}
