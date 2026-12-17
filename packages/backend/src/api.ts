import type {
  AddHostsResult,
  CreateFindingResult,
  HostRecord,
  HostSource,
  ImportHistoryResult,
  Result,
  ScannerConfig,
  ScanProgress,
  ServiceFingerprint,
} from "shared";
import { err, ok } from "shared";

import { StoreRepository } from "./repositories/db";
import { loadConfig, saveConfig } from "./services/config";
import { createFindingForHost } from "./services/findings";
import { loadServiceFingerprints } from "./services/fingerprints";
import { collectHistoryHosts, isHostInScope } from "./services/history";
import { ScannerEngine } from "./services/scanner";
import type { BackendSDK } from "./types";
import { normalizeHost, parseHostsInput } from "./utils/hosts";

const MAX_HOSTS = 20000;

type Services = {
  repo: StoreRepository;
  engine: ScannerEngine;
  fingerprints: ServiceFingerprint[];
};

let servicesPromise: Promise<Services> | undefined;

const createServices = async (sdk: BackendSDK): Promise<Services> => {
  const db = await sdk.meta.db();
  const repo = new StoreRepository(db);
  await repo.init();
  const fingerprints = await loadServiceFingerprints(sdk);
  const engine = new ScannerEngine(sdk, repo, fingerprints);
  return { repo, engine, fingerprints };
};

const getServices = (sdk: BackendSDK): Promise<Services> => {
  if (servicesPromise === undefined) {
    servicesPromise = createServices(sdk).catch((error: unknown) => {
      servicesPromise = undefined;
      throw error;
    });
  }
  return servicesPromise;
};

const failure = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const fetchScopes = async (sdk: BackendSDK) => {
  try {
    return await sdk.scope.getAll();
  } catch (error) {
    throw new Error(
      `Could not read Caido scope. Open or create a project in Caido and try again (${failure(error)}).`,
    );
  }
};

const newHostRecord = (
  host: string,
  source: HostSource,
  addedAt: number,
): HostRecord => ({
  host,
  source,
  addedAt,
  status: "unscanned",
  http: [],
  matches: [],
  notes: [],
  findingCreated: false,
});

export const getConfig = async (
  sdk: BackendSDK,
): Promise<Result<ScannerConfig>> => {
  try {
    const { repo } = await getServices(sdk);
    return ok(await loadConfig(repo));
  } catch (error) {
    return err(failure(error));
  }
};

export const updateConfig = async (
  sdk: BackendSDK,
  updates: Partial<ScannerConfig>,
): Promise<Result<ScannerConfig>> => {
  try {
    const { repo } = await getServices(sdk);
    const current = await loadConfig(repo);
    const next = await saveConfig(repo, current, updates ?? {});
    return ok(next);
  } catch (error) {
    return err(failure(error));
  }
};

export const listHosts = async (
  sdk: BackendSDK,
): Promise<Result<HostRecord[]>> => {
  try {
    const { repo } = await getServices(sdk);
    return ok(await repo.listHosts());
  } catch (error) {
    return err(failure(error));
  }
};

export const addHosts = async (
  sdk: BackendSDK,
  input: string,
): Promise<Result<AddHostsResult>> => {
  try {
    const { repo } = await getServices(sdk);
    const parsed = parseHostsInput(input);
    if (parsed.valid.length === 0 && parsed.invalid.length === 0) {
      return err("Enter at least one hostname");
    }
    const existing = new Set(
      (await repo.listHosts()).map((record) => record.host),
    );
    const fresh = parsed.valid.filter((host) => !existing.has(host));
    if (existing.size + fresh.length > MAX_HOSTS) {
      return err(
        `Host limit reached (${MAX_HOSTS}). Remove some hosts before adding more.`,
      );
    }
    const now = Date.now();
    for (const host of fresh) {
      await repo.upsertHost(newHostRecord(host, "manual", now));
    }
    if (fresh.length > 0) {
      sdk.api.send("hosts:changed");
    }
    return ok({
      added: fresh.length,
      duplicates: parsed.duplicates + (parsed.valid.length - fresh.length),
      invalid: parsed.invalid,
    });
  } catch (error) {
    return err(failure(error));
  }
};

export const importFromHistory = async (
  sdk: BackendSDK,
): Promise<Result<ImportHistoryResult>> => {
  try {
    const { repo } = await getServices(sdk);
    const config = await loadConfig(repo);
    const scopes = config.scopeOnly ? await fetchScopes(sdk) : [];
    const history = await collectHistoryHosts(sdk, config.scopeOnly, scopes);

    const existing = new Set(
      (await repo.listHosts()).map((record) => record.host),
    );
    const fresh = history.hosts.filter((host) => !existing.has(host));
    if (existing.size + fresh.length > MAX_HOSTS) {
      return err(
        `Importing ${fresh.length} hosts would exceed the host limit (${MAX_HOSTS}). Remove some hosts first.`,
      );
    }
    const now = Date.now();
    for (const host of fresh) {
      await repo.upsertHost(newHostRecord(host, "history", now));
    }
    if (fresh.length > 0) {
      sdk.api.send("hosts:changed");
    }
    return ok({
      found: history.found,
      added: fresh.length,
      outOfScope: history.outOfScope,
      noScope: history.noScope,
    });
  } catch (error) {
    return err(failure(error));
  }
};

export const removeHost = async (
  sdk: BackendSDK,
  host: string,
): Promise<Result<void>> => {
  try {
    const normalized = normalizeHost(host);
    if (normalized === undefined) {
      return err("Invalid hostname");
    }
    const { repo } = await getServices(sdk);
    const removed = await repo.deleteHost(normalized);
    if (!removed) {
      return err("Host not found");
    }
    sdk.api.send("hosts:changed");
    return ok(undefined);
  } catch (error) {
    return err(failure(error));
  }
};

export const clearHosts = async (sdk: BackendSDK): Promise<Result<void>> => {
  try {
    const { repo } = await getServices(sdk);
    await repo.clearHosts();
    sdk.api.send("hosts:changed");
    return ok(undefined);
  } catch (error) {
    return err(failure(error));
  }
};

export const startScan = async (
  sdk: BackendSDK,
  hosts?: string[],
): Promise<Result<ScanProgress>> => {
  try {
    const { repo, engine } = await getServices(sdk);
    if (engine.isRunning()) {
      return err("A scan is already running");
    }
    const config = await loadConfig(repo);
    const all = await repo.listHosts();
    if (all.length === 0) {
      return err("Add hosts or import them from HTTP history before scanning");
    }

    let targets: HostRecord[];
    if (Array.isArray(hosts) && hosts.length > 0) {
      const wanted = new Set<string>();
      for (const entry of hosts) {
        const normalized = normalizeHost(String(entry));
        if (normalized !== undefined) {
          wanted.add(normalized);
        }
      }
      targets = all.filter((record) => wanted.has(record.host));
      if (targets.length === 0) {
        return err("None of the selected hosts are in the radar list");
      }
    } else {
      targets = all;
    }

    let skipped = 0;
    if (config.scopeOnly) {
      const scopes = await fetchScopes(sdk);
      if (scopes.length > 0) {
        const filtered = targets.filter((record) =>
          isHostInScope(record.host, scopes),
        );
        skipped = targets.length - filtered.length;
        targets = filtered;
        if (targets.length === 0) {
          return err(
            "None of the selected hosts are inside the Caido scope. Adjust the scope or turn off Scope only in Settings.",
          );
        }
      }
    }

    return engine.start(
      targets.map((record) => record.host),
      skipped,
    );
  } catch (error) {
    return err(failure(error));
  }
};

export const cancelScan = async (sdk: BackendSDK): Promise<Result<void>> => {
  try {
    const { engine } = await getServices(sdk);
    return engine.cancel();
  } catch (error) {
    return err(failure(error));
  }
};

export const getProgress = async (
  sdk: BackendSDK,
): Promise<Result<ScanProgress>> => {
  try {
    const { engine } = await getServices(sdk);
    return ok(engine.getProgress());
  } catch (error) {
    return err(failure(error));
  }
};

export const createFinding = async (
  sdk: BackendSDK,
  host: string,
): Promise<Result<CreateFindingResult>> => {
  try {
    const normalized = normalizeHost(host);
    if (normalized === undefined) {
      return err("Invalid hostname");
    }
    const { repo } = await getServices(sdk);
    const config = await loadConfig(repo);
    const record = await repo.getHost(normalized);
    if (record === undefined) {
      return err("Host not found");
    }
    const result = await createFindingForHost(sdk, repo, record, config);
    return ok(result);
  } catch (error) {
    return err(failure(error));
  }
};
