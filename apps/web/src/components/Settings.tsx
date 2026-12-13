import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RotateCcw, Save, Settings2, X } from 'lucide-react';
import type { LlmSettingsPublic } from '@git-explorer/shared';
import { api } from '../lib/api';
import { SPRING_SNAPPY } from '../lib/motion';

interface SettingsProps {
  open: boolean;
  onClose: () => void;
}

export function Settings({ open, onClose }: SettingsProps) {
  const [settings, setSettings] = useState<LlmSettingsPublic | null>(null);
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatus(null);
    api
      .getSettings()
      .then((res) => {
        setSettings(res);
        setBaseUrl(res.baseUrl);
        setModel(res.model);
        setApiKey('');
      })
      .catch(() => {
        setStatus('Could not load settings from server.');
      });
  }, [open]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const updated = await api.updateSettings({
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      });
      setSettings(updated);
      setApiKey('');
      setStatus('Saved runtime LLM settings.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const reset = await api.resetSettings();
      setSettings(reset);
      setBaseUrl(reset.baseUrl);
      setModel(reset.model);
      setApiKey('');
      setStatus('Reset to environment defaults.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to reset settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={SPRING_SNAPPY}
            onClick={(e) => e.stopPropagation()}
            className="gborder material-thick w-full max-w-[480px] overflow-hidden rounded-2xl shadow-[var(--shadow-pop)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-[var(--brand)]" />
                <h2 className="text-[14px] font-semibold text-[var(--ink)]">
                  Runtime LLM Settings
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="rounded-md p-1 text-[var(--ink-3)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 p-5">
              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-3)]">
                  OpenAI-compatible Base URL
                </label>
                <input
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 font-mono text-[12.5px] text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-3)]">
                  Model
                </label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="gpt-4o-mini"
                  className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 font-mono text-[12.5px] text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--ink-3)]">
                    API Key
                  </label>
                  {settings?.hasApiKey && (
                    <span className="font-mono text-[11px] text-[var(--ok)]">
                      Active ({settings.apiKeyMasked})
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Leave blank to keep existing key"
                  className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 font-mono text-[12.5px] text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
                />
              </div>

              {status && (
                <p className="rounded-lg bg-[var(--surface-2)] px-3 py-2 text-[12px] text-[var(--ink-2)]">
                  {status}
                </p>
              )}

              <div className="flex items-center justify-between border-t border-[var(--line)] pt-4">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={saving}
                  className="press inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="press inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand)] px-4 py-1.5 text-[12.5px] font-semibold text-[var(--brand-ink)] hover:brightness-105 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
