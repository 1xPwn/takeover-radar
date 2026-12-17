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

const upsertHost = (record: HostRecord): void => {
  const index = hosts.value.findIndex((entry) => entry.host === record.host);
  if (index === -1) {
    hosts.value = [...hosts.value, record];
    return;
  }
  const next = [...hosts.value];
  next[index] = record;
  hosts.value = next;
};

export const refreshHosts = async (sdk: FrontendSDK): Promise<void> => {
  const result = await sdk.backend.listHosts();
  if (result.kind === "Ok") {
    hosts.value = result.value;
    const known = new Set(result.value.map((entry) => entry.host));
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
    progress.value = result.value;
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
    progress.value = value;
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
    upsertHost(record);
  });

  sdk.backend.onEvent("hosts:changed", () => {
    void refreshHosts(sdk);
  });
};
