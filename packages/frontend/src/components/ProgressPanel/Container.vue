<script setup lang="ts">
import Button from "primevue/button";
import Tag from "primevue/tag";
import type { ScanState } from "shared";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import { useSDK } from "@/plugins/sdk";
import {
  applyScanProgress,
  hosts,
  isScanning,
  progress,
  selection,
} from "@/state/radar";
import type { TagSeverity } from "@/utils/format";

const sdk = useSDK();
const starting = ref(false);

type StatTone = "default" | "success" | "danger" | "warn";

const counts = computed(() => {
  const result = {
    total: hosts.value.length,
    vulnerable: 0,
    review: 0,
    clean: 0,
    unscanned: 0,
    error: 0,
  };
  for (const record of hosts.value) {
    switch (record.status) {
      case "vulnerable":
        result.vulnerable += 1;
        break;
      case "review":
        result.review += 1;
        break;
      case "clean":
        result.clean += 1;
        break;
      case "error":
        result.error += 1;
        break;
      default:
        result.unscanned += 1;
    }
  }
  return result;
});

const percent = computed(() => {
  const current = progress.value;
  if (current.startedAt > 0 && current.total > 0) {
    return Math.min(100, Math.round((current.done / current.total) * 100));
  }
  if (hosts.value.length === 0) {
    return 0;
  }
  const scanned = hosts.value.filter(
    (record) => record.status !== "unscanned",
  ).length;
  return Math.round((scanned / hosts.value.length) * 100);
});

const stateLabel = computed(() => {
  const state: ScanState = progress.value.state;
  const labels: Record<ScanState, string> = {
    idle: "Idle",
    running: "Scanning",
    completed: "Completed",
    cancelled: "Cancelled",
    failed: "Failed",
  };
  return labels[state];
});

const stateSeverity = computed<TagSeverity>(() => {
  switch (progress.value.state) {
    case "running":
    case "completed":
      return "success";
    case "cancelled":
      return "warn";
    case "failed":
      return "danger";
    default:
      return "secondary";
  }
});

const clock = ref(Date.now());
let clockTimer: number | undefined;

onMounted(() => {
  clockTimer = window.setInterval(() => {
    clock.value = Date.now();
  }, 500);
});

onBeforeUnmount(() => {
  if (clockTimer !== undefined) {
    window.clearInterval(clockTimer);
  }
});

const elapsed = computed(() => {
  const current = progress.value;
  let measured = 0;
  if (current.state === "running" && current.startedAt > 0) {
    measured = Math.max(0, clock.value - current.startedAt);
  } else if (current.startedAt > 0) {
    measured = Math.max(
      0,
      (current.finishedAt ?? current.startedAt) - current.startedAt,
    );
  }
  const totalSeconds = Math.floor(measured / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${(measured / 1000).toFixed(1)}s`;
});

const target = computed(() => {
  const current = progress.value;
  if (current.state === "running" && current.currentHost !== undefined) {
    return `Probing ${current.currentHost}`;
  }
  if (hosts.value.length === 0) {
    return "No hosts on the radar yet. Add hosts or import them from HTTP history.";
  }
  const attention = counts.value.vulnerable + counts.value.review;
  return `${counts.value.total} hosts tracked · ${attention} need${
    attention === 1 ? "s" : ""
  } attention`;
});

const hint = computed(() => {
  switch (progress.value.state) {
    case "running":
      return "Resolving DNS and probing HTTP for each host. Cancel at any time.";
    case "completed":
      return "Scan finished. Review the takeover candidates below.";
    case "cancelled":
      return "Scan cancelled. Hosts already probed keep their results.";
    case "failed":
      return "Scan failed. Review the error below.";
    default:
      return hosts.value.length > 0
        ? "Select hosts to scan a subset, or scan every host on the radar."
        : "Add a host or import from HTTP history to get started.";
  }
});

const hintIcon = computed(() => {
  switch (progress.value.state) {
    case "running":
      return "fa-satellite-dish";
    case "completed":
      return "fa-circle-check";
    case "cancelled":
      return "fa-circle-stop";
    case "failed":
      return "fa-circle-exclamation";
    default:
      return "fa-satellite-dish";
  }
});

const hintTone = computed(() => {
  switch (progress.value.state) {
    case "running":
    case "completed":
      return "text-fg-success";
    case "cancelled":
      return "text-fg-warn";
    case "failed":
      return "text-fg-danger";
    default:
      return "text-fg-subtle";
  }
});

const barTone = computed(() => {
  switch (progress.value.state) {
    case "running":
    case "completed":
      return "bg-fill-success";
    case "cancelled":
      return "bg-fill-warn";
    case "failed":
      return "bg-fill-danger";
    default:
      return "bg-fill-neutral-subtle";
  }
});

const stats = computed<
  {
    label: string;
    value: number;
    icon: string;
    tone: StatTone;
  }[]
>(() => {
  const current = counts.value;
  return [
    {
      label: "Hosts",
      value: current.total,
      icon: "fa-satellite",
      tone: "default",
    },
    {
      label: "Vulnerable",
      value: current.vulnerable,
      icon: "fa-triangle-exclamation",
      tone: current.vulnerable > 0 ? "danger" : "default",
    },
    {
      label: "Review",
      value: current.review,
      icon: "fa-magnifying-glass",
      tone: current.review > 0 ? "warn" : "default",
    },
    {
      label: "Clean",
      value: current.clean,
      icon: "fa-circle-check",
      tone: current.clean > 0 ? "success" : "default",
    },
    {
      label: "Unscanned",
      value: current.unscanned,
      icon: "fa-hourglass-half",
      tone: "default",
    },
    {
      label: "Errors",
      value: current.error,
      icon: "fa-plug-circle-xmark",
      tone: current.error > 0 ? "danger" : "default",
    },
  ];
});

const toneClass = (tone: StatTone): string => {
  switch (tone) {
    case "success":
      return "text-fg-success";
    case "danger":
      return "text-fg-danger";
    case "warn":
      return "text-fg-warn";
    default:
      return "text-fg-strong";
  }
};

const startScan = async (hostList?: string[]) => {
  if (starting.value) {
    return;
  }
  starting.value = true;
  try {
    const result = await sdk.backend.startScan(hostList);
    if (result.kind === "Error") {
      sdk.window.showToast(result.error, { variant: "error" });
      return;
    }
    progress.value = applyScanProgress(progress.value, result.value);
    if (hostList !== undefined) {
      selection.value = [];
    }
  } finally {
    starting.value = false;
  }
};

const scanAll = () => {
  void startScan();
};

const scanSelected = () => {
  const names = selection.value.map((record) => record.host);
  if (names.length === 0) {
    return;
  }
  void startScan(names);
};

const cancel = async () => {
  const result = await sdk.backend.cancelScan();
  if (result.kind === "Error") {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};
</script>

<template>
  <div
    class="shrink-0 rounded border border-line-subtle bg-surface-subtle p-4 flex flex-col gap-3"
  >
    <div class="flex items-start gap-3 flex-wrap">
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <h2 class="text-heading text-fg-strong">Scan overview</h2>
          <Tag :value="stateLabel" :severity="stateSeverity" />
          <span
            v-if="isScanning"
            class="inline-flex items-center gap-1.5 text-caption text-fg-success"
          >
            <span
              class="w-1.5 h-1.5 rounded-full bg-fill-success animate-pulse"
            ></span>
            Live
          </span>
        </div>
        <p class="text-caption text-fg-muted truncate mt-0.5" :title="target">
          {{ target }}
        </p>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <Button
          v-if="isScanning"
          label="Cancel"
          icon="fas fa-xmark"
          size="small"
          severity="danger"
          outlined
          @click="cancel"
        />
        <template v-else>
          <Button
            v-if="selection.length > 0"
            :label="`Scan selected (${selection.length})`"
            icon="fas fa-list-check"
            size="small"
            severity="contrast"
            outlined
            :loading="starting"
            :disabled="starting"
            @click="scanSelected"
          />
          <Button
            label="Scan all hosts"
            icon="fas fa-play"
            size="small"
            severity="secondary"
            :loading="starting"
            :disabled="starting || hosts.length === 0"
            @click="scanAll"
          />
        </template>
      </div>
    </div>

    <div class="flex flex-col gap-1.5">
      <div class="flex items-center justify-between gap-2 text-caption">
        <span class="text-fg-muted">Progress</span>
        <span class="font-mono text-fg-strong">{{ percent }}%</span>
      </div>
      <div
        class="h-2 rounded-full bg-surface-page overflow-hidden"
        role="progressbar"
        aria-label="Scan progress"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="percent"
      >
        <div
          class="h-full rounded-full transition-all duration-300"
          :class="barTone"
          :style="{ width: `${percent}%` }"
        ></div>
      </div>
      <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-caption">
        <span class="inline-flex items-center gap-1.5" :class="hintTone">
          <i class="fas" :class="hintIcon"></i>
          {{ hint }}
        </span>
        <span
          v-if="progress.startedAt > 0 && progress.skipped > 0"
          class="ml-auto inline-flex items-center gap-1.5 text-fg-warn"
        >
          <i class="fas fa-filter"></i>
          {{ progress.skipped }} out-of-scope skipped
        </span>
        <span
          v-else-if="progress.startedAt > 0"
          class="ml-auto inline-flex items-center gap-1.5 text-fg-subtle font-mono"
        >
          <i class="fas fa-clock"></i>
          {{ elapsed }}
        </span>
      </div>
    </div>

    <div class="grid grid-cols-3 gap-2">
      <div
        v-for="stat in stats"
        :key="stat.label"
        class="rounded border border-line-subtle bg-surface-page px-3 py-2 min-w-0"
      >
        <div class="flex items-center gap-1.5 text-caption text-fg-muted">
          <i class="fas text-fg-subtle" :class="stat.icon"></i>
          <span>{{ stat.label }}</span>
        </div>
        <div class="flex items-baseline gap-1 mt-0.5">
          <span class="text-heading font-mono" :class="toneClass(stat.tone)">{{
            stat.value
          }}</span>
        </div>
      </div>
    </div>

    <div
      v-if="progress.error !== undefined"
      class="flex items-start gap-2 rounded border border-line-danger bg-surface-danger px-3 py-2"
    >
      <i
        class="fas fa-triangle-exclamation text-caption text-fg-danger mt-0.5"
      ></i>
      <div class="min-w-0">
        <p class="text-caption text-fg-danger-strong">Scan failed</p>
        <p class="text-caption text-fg-muted break-words">
          {{ progress.error }}
        </p>
      </div>
    </div>
  </div>
</template>
