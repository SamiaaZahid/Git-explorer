import dotenv from 'dotenv';
import path from 'node:path';
import type { LlmSettings, LlmSettingsPublic, LlmSettingsUpdateRequest } from '@git-explorer/shared';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export interface AppConfig {
  port: number;
  host: string;
  repoCacheDir: string;
  defaultLlm: LlmSettings;
}

export function loadAppConfig(): AppConfig {
  const port = Number(process.env.PORT ?? 3001) || 3001;
  const host = process.env.HOST?.trim() || '0.0.0.0';
  const repoCacheDir = path.resolve(
    process.env.REPO_CACHE_DIR?.trim() || 'D:/Projects/git-history-explorer/.repo-cache',
  );
  const defaultLlm: LlmSettings = {
    baseUrl: (process.env.LLM_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: process.env.LLM_MODEL?.trim() || 'gpt-4o-mini',
    apiKey: process.env.LLM_API_KEY?.trim() || '',
  };

  return {
    port,
    host,
    repoCacheDir,
    defaultLlm,
  };
}

export function maskApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '*'.repeat(key.length);
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export class SettingsStore {
  private readonly envDefaults: LlmSettings;
  private override: Partial<LlmSettings> = {};

  constructor(envDefaults: LlmSettings) {
    this.envDefaults = { ...envDefaults };
  }

  getEffectiveLlmSettings(): LlmSettings {
    return {
      baseUrl: (this.override.baseUrl ?? this.envDefaults.baseUrl).replace(/\/+$/, ''),
      model: this.override.model ?? this.envDefaults.model,
      apiKey: this.override.apiKey ?? this.envDefaults.apiKey,
    };
  }

  getPublicSettings(): LlmSettingsPublic {
    const effective = this.getEffectiveLlmSettings();
    const hasOverride =
      this.override.baseUrl !== undefined ||
      this.override.model !== undefined ||
      this.override.apiKey !== undefined;

    return {
      baseUrl: effective.baseUrl,
      model: effective.model,
      hasApiKey: effective.apiKey.trim().length > 0,
      apiKeyMasked: maskApiKey(effective.apiKey),
      source: hasOverride ? 'runtime-override' : 'env',
    };
  }

  update(patch: LlmSettingsUpdateRequest): LlmSettingsPublic {
    if (patch.baseUrl !== undefined) {
      const trimmed = patch.baseUrl.trim().replace(/\/+$/, '');
      if (trimmed.length > 0) {
        this.override.baseUrl = trimmed;
      } else {
        delete this.override.baseUrl;
      }
    }
    if (patch.model !== undefined) {
      const trimmed = patch.model.trim();
      if (trimmed.length > 0) {
        this.override.model = trimmed;
      } else {
        delete this.override.model;
      }
    }
    if (patch.apiKey !== undefined) {
      this.override.apiKey = patch.apiKey.trim();
    }
    return this.getPublicSettings();
  }

  reset(): LlmSettingsPublic {
    this.override = {};
    return this.getPublicSettings();
  }
}
