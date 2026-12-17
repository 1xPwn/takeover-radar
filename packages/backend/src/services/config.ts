import type { DohProvider, ScannerConfig } from "shared";

import type { StoreRepository } from "../repositories/db";

const CONFIG_KEY = "config";

const DEFAULT_CONFIG: ScannerConfig = {
  dnsEnabled: true,
  dohProvider: "cloudflare",
  customDohUrl: "",
  wildcardCheck: true,
  concurrency: 6,
  timeoutMs: 8000,
  scopeOnly: true,
  includeEdgeCases: true,
};

const PROVIDERS: DohProvider[] = ["cloudflare", "google", "custom"];

const clampNumber = (
  value: number,
  fallback: number,
  min: number,
  max: number,
): number => {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const mergeConfig = (
  base: ScannerConfig,
  raw: unknown,
  strict: boolean,
): ScannerConfig => {
  if (!isRecord(raw)) {
    if (strict) {
      throw new Error("Invalid configuration payload");
    }
    return { ...base };
  }

  const next: ScannerConfig = { ...base };

  const readBoolean = (key: keyof ScannerConfig): boolean => {
    const value = raw[key];
    if (typeof value === "boolean") {
      return value;
    }
    if (strict && value !== undefined) {
      throw new Error(`Invalid value for ${key}`);
    }
    return base[key] as boolean;
  };

  const readNumber = (
    key: keyof ScannerConfig,
    min: number,
    max: number,
  ): number => {
    const value = raw[key];
    if (typeof value === "number") {
      return clampNumber(value, base[key] as number, min, max);
    }
    if (strict && value !== undefined) {
      throw new Error(`Invalid value for ${key}`);
    }
    return base[key] as number;
  };

  next.dnsEnabled = readBoolean("dnsEnabled");
  next.wildcardCheck = readBoolean("wildcardCheck");
  next.scopeOnly = readBoolean("scopeOnly");
  next.includeEdgeCases = readBoolean("includeEdgeCases");
  next.concurrency = readNumber("concurrency", 1, 16);
  next.timeoutMs = readNumber("timeoutMs", 2000, 30000);

  if (raw.dohProvider !== undefined) {
    if (
      typeof raw.dohProvider === "string" &&
      PROVIDERS.includes(raw.dohProvider as DohProvider)
    ) {
      next.dohProvider = raw.dohProvider as DohProvider;
    } else if (strict) {
      throw new Error("Invalid DoH provider");
    }
  }

  if (raw.customDohUrl !== undefined) {
    if (typeof raw.customDohUrl === "string") {
      next.customDohUrl = raw.customDohUrl.trim();
    } else if (strict) {
      throw new Error("Invalid custom DoH URL");
    }
  }

  if (next.dohProvider === "custom") {
    const problem = validateCustomDohUrl(next.customDohUrl);
    if (problem !== undefined) {
      throw new Error(problem);
    }
  }

  return next;
};

const validateCustomDohUrl = (url: string): string | undefined => {
  const trimmed = url.trim();
  if (trimmed === "") {
    return "Custom DoH URL is required";
  }
  if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
    return "Custom DoH URL must start with https:// or http://";
  }
  if (!trimmed.includes("{name}") || !trimmed.includes("{type}")) {
    return "Custom DoH URL must contain {name} and {type} placeholders";
  }
  try {
    const sample = trimmed
      .replace("{name}", "example.com")
      .replace("{type}", "A");
    new URL(sample);
  } catch {
    return "Custom DoH URL is not a valid URL";
  }
  return undefined;
};

export const loadConfig = async (
  repo: StoreRepository,
): Promise<ScannerConfig> => {
  const raw = await repo.getSetting(CONFIG_KEY);
  if (raw === undefined) {
    return { ...DEFAULT_CONFIG };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return mergeConfig(DEFAULT_CONFIG, parsed, false);
  } catch {
    return { ...DEFAULT_CONFIG };
  }
};

export const saveConfig = async (
  repo: StoreRepository,
  current: ScannerConfig,
  updates: Partial<ScannerConfig>,
): Promise<ScannerConfig> => {
  const next = mergeConfig(current, updates, true);
  await repo.setSetting(CONFIG_KEY, JSON.stringify(next));
  return next;
};
