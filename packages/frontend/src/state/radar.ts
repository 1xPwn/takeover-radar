import type { HostRecord, ScannerConfig, ScanProgress } from "shared";
import { computed, ref } from "vue";

import type { FrontendSDK } from "@/types";

export const hosts = ref<HostRecord[]>([]);
export const config = ref<ScannerConfig | undefined>(undefined);
export const selection = ref<HostRecord[]>([]);
export const progress = ref<ScanProgress>({
  state: "idle",
  total: 0,
  done: 0,
  vulnerable: 0,
  review: 0,
  errors: 0,
  skipped: 0,
  startedAt: 0,
});

export const isScanning = computed(() => progress.value.state === "running");

export const applyScanProgress = (
  current: ScanProgress,
  incoming: ScanProgress,
): ScanProgress => {
  if (incoming.startedAt < current.startedAt) {
    return current;
  }
  if (current.startedAt === incoming.startedAt) {
    if (incoming.state === "running" && current.state !== "running") {
      return current;
    }
    if (current.done > incoming.done) {
      return current;
    }
  }
  return incoming;
};

let hostsRefreshId = 0;
let hostEventVersion = 0;
const hostEventOverrides = new Map<
  string,
  { version: number; record: HostRecord }
>();

const updateHostRecord = (record: HostRecord): void => {
  hostEventVersion += 1;
  hostEventOverrides.set(record.host, {
    version: hostEventVersion,
    record,
  });
  const index = hosts.value.findIndex((entry) => entry.host === record.host);
  if (index === -1) {
    // Ignore results for hosts that were removed while the event was in
    // flight instead of resurrecting the row in the UI.
    return;
  }
  const next = [...hosts.value];
  next[index] = record;
  hosts.value = next;
};

export const refreshHosts = async (sdk: FrontendSDK): Promise<void> => {
  const refreshId = ++hostsRefreshId;
  const eventVersion = hostEventVersion;
  const result = await sdk.backend.listHosts();
  if (refreshId !== hostsRefreshId) {
    return;
  }
  if (result.kind === "Ok") {
    const merged = new Map(
      result.value.map((record) => [record.host, record] as const),
    );
    for (const [host, entry] of hostEventOverrides) {
      if (entry.version > eventVersion && merged.has(host)) {
        merged.set(host, entry.record);
      }
    }
    hostEventOverrides.clear();
    const next = [...merged.values()];
    hosts.value = next;
    const known = new Set(next.map((entry) => entry.host));
    selection.value = selection.value.filter((entry) => known.has(entry.host));
  }
};

const refreshConfig = async (sdk: FrontendSDK): Promise<void> => {
  const result = await sdk.backend.getConfig();
  if (result.kind === "Ok") {
    config.value = result.value;
  }
};

const refreshProgress = async (sdk: FrontendSDK): Promise<void> => {
  const result = await sdk.backend.getProgress();
  if (result.kind === "Ok") {
    progress.value = applyScanProgress(progress.value, result.value);
  }
};

export const refreshAll = async (sdk: FrontendSDK): Promise<void> => {
  await Promise.all([
    refreshHosts(sdk),
    refreshConfig(sdk),
    refreshProgress(sdk),
  ]);
};

export const wireRadarEvents = (sdk: FrontendSDK): void => {
  sdk.backend.onEvent("scan:progress", (value) => {
    const next = applyScanProgress(progress.value, value);
    const applied = next !== progress.value;
    progress.value = next;
    if (!applied) {
      return;
    }
    if (
      value.state === "completed" ||
      value.state === "cancelled" ||
      value.state === "failed"
    ) {
      void refreshHosts(sdk);
    }
    if (value.state === "failed" && value.error !== undefined) {
      sdk.window.showToast(value.error, { variant: "error" });
    }
  });

  sdk.backend.onEvent("scan:result", (record) => {
    updateHostRecord(record);
  });

  sdk.backend.onEvent("hosts:changed", () => {
    void refreshHosts(sdk);
  });
};
