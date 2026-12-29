<script setup lang="ts">
import Button from "primevue/button";
import Column from "primevue/column";
import DataTable from "primevue/datatable";
import InputText from "primevue/inputtext";
import Select from "primevue/select";
import Tag from "primevue/tag";
import type { Confidence, HostRecord, HostStatus, MatchKind } from "shared";
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { HostDetailDialog } from "@/components/HostDetailDialog";
import { useSDK } from "@/plugins/sdk";
import {
  applyScanProgress,
  hosts,
  isScanning,
  progress,
  refreshHosts,
  selection,
} from "@/state/radar";
import { exportHosts } from "@/utils/export";
import {
  confidenceSeverity,
  confidenceTag,
  formatAge,
  formatDateTime,
  matchKindLabel,
  statusLabel,
  statusSeverity,
  statusWeight,
} from "@/utils/format";

const sdk = useSDK();
const filter = ref("");
const statusFilter = ref<"all" | HostStatus>("all");
const first = ref(0);
const detailHost = ref<string | undefined>(undefined);
const startingHost = ref<string | undefined>(undefined);
const creatingFindingHost = ref<string | undefined>(undefined);
const confirmRemoveSelection = ref(false);
const confirmClear = ref(false);
let removeTimer: number | undefined;
let clearTimer: number | undefined;

const statusOptions: { label: string; value: "all" | HostStatus }[] = [
  { label: "All statuses", value: "all" },
  { label: "Confirmed", value: "vulnerable" },
  { label: "Review", value: "review" },
  { label: "Clean", value: "clean" },
  { label: "Unscanned", value: "unscanned" },
  { label: "Error", value: "error" },
];

const orderedHosts = computed(() =>
  [...hosts.value].sort(
    (left, right) =>
      statusWeight(left.status) - statusWeight(right.status) ||
      left.host.localeCompare(right.host),
  ),
);

const filtered = computed(() => {
  const needle = filter.value.trim().toLowerCase();
  return orderedHosts.value.filter((record) => {
    if (statusFilter.value !== "all" && record.status !== statusFilter.value) {
      return false;
    }
    if (needle === "") {
      return true;
    }
    const top = record.matches[0];
    const haystack = [
      record.host,
      top?.service ?? "",
      record.dns?.cnameChain.join(" ") ?? "",
      record.http.map((probe) => probe.title ?? "").join(" "),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
});

const filterActive = computed(
  () => filter.value.trim() !== "" || statusFilter.value !== "all",
);

watch([filter, statusFilter], () => {
  first.value = 0;
});

watch(
  () => hosts.value.length,
  () => {
    first.value = 0;
  },
);

watch(isScanning, (value) => {
  if (value) {
    confirmRemoveSelection.value = false;
    confirmClear.value = false;
  }
});

const openDetail = (record: HostRecord) => {
  detailHost.value = record.host;
};

const closeDetail = () => {
  detailHost.value = undefined;
};

const onDetailVisibility = (value: boolean) => {
  if (!value) {
    closeDetail();
  }
};

const isInteractiveTarget = (target: EventTarget | undefined): boolean => {
  if (!(target instanceof Element)) {
    return false;
  }
  return (
    target.closest(
      "button, a, input, select, textarea, label, [role='checkbox'], .p-checkbox",
    ) !== null
  );
};

const onRowClick = (event: { data: HostRecord; originalEvent?: Event }) => {
  if (isInteractiveTarget(event.originalEvent?.target ?? undefined)) {
    return;
  }
  openDetail(event.data);
};

const startHostScan = async (host: string) => {
  if (isScanning.value || startingHost.value !== undefined) {
    return;
  }
  startingHost.value = host;
  try {
    const result = await sdk.backend.startScan([host]);
    if (result.kind === "Error") {
      sdk.window.showToast(result.error, { variant: "error" });
      return;
    }
    progress.value = applyScanProgress(progress.value, result.value);
  } finally {
    startingHost.value = undefined;
  }
};

const scanHost = (record: HostRecord) => {
  void startHostScan(record.host);
};

const createFinding = async (record: HostRecord) => {
  if (creatingFindingHost.value !== undefined) {
    return;
  }
  creatingFindingHost.value = record.host;
  try {
    const result = await sdk.backend.createFinding(record.host);
    if (result.kind === "Error") {
      sdk.window.showToast(result.error, { variant: "error" });
      return;
    }
    if (result.value.created) {
      sdk.window.showToast(result.value.title ?? "Finding created", {
        variant: "success",
      });
    } else {
      sdk.window.showToast("A finding already exists for this match", {
        variant: "info",
      });
    }
    await refreshHosts(sdk);
  } finally {
    creatingFindingHost.value = undefined;
  }
};

const removeSelected = async () => {
  if (!confirmRemoveSelection.value) {
    confirmRemoveSelection.value = true;
    if (removeTimer !== undefined) {
      window.clearTimeout(removeTimer);
    }
    removeTimer = window.setTimeout(() => {
      confirmRemoveSelection.value = false;
    }, 4000);
    return;
  }
  if (removeTimer !== undefined) {
    window.clearTimeout(removeTimer);
    removeTimer = undefined;
  }
  confirmRemoveSelection.value = false;
  const targets = selection.value.map((record) => record.host);
  if (targets.length === 0) {
    return;
  }
  let removed = 0;
  let failure = "";
  for (const host of targets) {
    const result = await sdk.backend.removeHost(host);
    if (result.kind === "Ok") {
      removed += 1;
    } else {
      failure = result.error;
    }
  }
  selection.value = [];
  await refreshHosts(sdk);
  if (failure !== "") {
    sdk.window.showToast(failure, { variant: "error" });
  }
  if (removed > 0) {
    sdk.window.showToast(`Removed ${removed} host${removed === 1 ? "" : "s"}`, {
      variant: "success",
    });
  }
};

const clearAll = async () => {
  if (!confirmClear.value) {
    confirmClear.value = true;
    if (clearTimer !== undefined) {
      window.clearTimeout(clearTimer);
    }
    clearTimer = window.setTimeout(() => {
      confirmClear.value = false;
    }, 4000);
    return;
  }
  if (clearTimer !== undefined) {
    window.clearTimeout(clearTimer);
    clearTimer = undefined;
  }
  confirmClear.value = false;
  const result = await sdk.backend.clearHosts();
  if (result.kind === "Error") {
    sdk.window.showToast(result.error, { variant: "error" });
    return;
  }
  selection.value = [];
  await refreshHosts(sdk);
  sdk.window.showToast("All hosts cleared", { variant: "success" });
};

const exportCurrent = (format: "csv" | "json") => {
  exportHosts(format, filtered.value);
};

const cnameTarget = (record: HostRecord): string => {
  const chain = record.dns?.cnameChain ?? [];
  return chain[chain.length - 1] ?? "";
};

const cnameCount = (record: HostRecord): number =>
  record.dns?.cnameChain.length ?? 0;

const cnameTitle = (record: HostRecord): string =>
  (record.dns?.cnameChain ?? []).join(" → ");

const topService = (record: HostRecord): string =>
  record.matches[0]?.service ?? "";

const topConfidence = (record: HostRecord): Confidence =>
  record.matches[0]?.confidence ?? "low";

const topKind = (record: HostRecord): MatchKind =>
  record.matches[0]?.kind ?? "http-fingerprint";

const httpCode = (record: HostRecord): number | undefined =>
  record.http.find((probe) => probe.status !== undefined)?.status;

onBeforeUnmount(() => {
  if (removeTimer !== undefined) {
    window.clearTimeout(removeTimer);
  }
  if (clearTimer !== undefined) {
    window.clearTimeout(clearTimer);
  }
});
</script>

<template>
  <div
    class="h-full min-h-0 flex flex-col rounded border border-line-subtle bg-surface-subtle overflow-hidden"
  >
    <div
      class="shrink-0 flex flex-col gap-2 px-3 py-2.5 border-b border-line-subtle"
    >
      <div class="flex items-center gap-2 flex-wrap">
        <div class="relative w-56">
          <i
            class="fas fa-magnifying-glass absolute left-2.5 top-1/2 -translate-y-1/2 text-caption text-fg-subtle"
          ></i>
          <InputText
            v-model="filter"
            placeholder="Search hosts or services…"
            class="w-full pl-8"
            aria-label="Search hosts"
          />
        </div>
        <Select
          v-model="statusFilter"
          :options="statusOptions"
          option-label="label"
          option-value="value"
          class="w-40"
          aria-label="Filter by status"
        />
        <span class="text-caption text-fg-subtle font-mono ml-auto">
          {{ filtered.length }} / {{ hosts.length }}
        </span>
      </div>
      <div class="flex items-center gap-2 flex-wrap">
        <Button
          v-if="selection.length > 0"
          :label="
            confirmRemoveSelection
              ? `Confirm remove (${selection.length})`
              : `Remove selected (${selection.length})`
          "
          icon="fas fa-trash"
          severity="danger"
          outlined
          size="small"
          @click="removeSelected"
        />
        <Button
          label="CSV"
          icon="fas fa-download"
          severity="contrast"
          text
          size="small"
          title="Export visible hosts as CSV"
          :disabled="filtered.length === 0"
          @click="exportCurrent('csv')"
        />
        <Button
          label="JSON"
          icon="fas fa-download"
          severity="contrast"
          text
          size="small"
          title="Export visible hosts as JSON"
          :disabled="filtered.length === 0"
          @click="exportCurrent('json')"
        />
        <Button
          v-if="hosts.length > 0"
          :label="confirmClear ? 'Confirm clear all' : 'Clear all'"
          icon="fas fa-broom"
          severity="danger"
          text
          size="small"
          class="ml-auto"
          @click="clearAll"
        />
      </div>
    </div>

    <DataTable
      v-model:first="first"
      v-model:selection="selection"
      :value="filtered"
      data-key="host"
      paginator
      :rows="50"
      :rows-per-page-options="[25, 50, 100]"
      size="small"
      scroll-height="flex"
      row-hover
      class="flex-1 min-h-0 flex flex-col"
      :pt="{
        bodyRow: { class: 'cursor-pointer' },
        tableContainer: { class: 'flex-1 min-h-0' },
      }"
      @row-click="onRowClick"
    >
      <template #empty>
        <div v-if="filterActive" class="flex flex-col items-center gap-2 py-12">
          <i class="fas fa-magnifying-glass text-title text-fg-subtle"></i>
          <span class="text-body text-fg-muted"
            >No hosts match these filters</span
          >
          <span class="text-caption text-fg-subtle">
            Try a different search or status.
          </span>
        </div>
        <div
          v-else-if="isScanning"
          class="flex flex-col items-center gap-2 py-12"
        >
          <span
            class="w-12 h-12 rounded-full border border-line-subtle bg-surface-page flex items-center justify-center"
          >
            <i
              class="fas fa-satellite-dish text-title text-fg-primary animate-pulse"
            ></i>
          </span>
          <span class="text-body text-fg-muted">Scanning hosts…</span>
          <span class="text-caption text-fg-subtle">
            DNS and HTTP probes are running in the background.
          </span>
        </div>
        <div v-else class="flex flex-col items-center gap-3 py-12">
          <span
            class="w-12 h-12 rounded-full border border-line-subtle bg-surface-page flex items-center justify-center"
          >
            <i class="fas fa-satellite-dish text-title text-fg-primary"></i>
          </span>
          <div class="text-center">
            <p class="text-heading text-fg-strong">No hosts on the radar yet</p>
            <p class="text-caption text-fg-muted">
              Add hostnames or import them from HTTP history, then start a scan.
            </p>
          </div>
          <div
            class="flex items-center gap-2 flex-wrap justify-center text-caption text-fg-subtle"
          >
            <span
              class="rounded-full border border-line-subtle bg-surface-page px-2 py-0.5"
              >1 · Add or import hosts</span
            >
            <span
              class="rounded-full border border-line-subtle bg-surface-page px-2 py-0.5"
              >2 · Scan</span
            >
            <span
              class="rounded-full border border-line-subtle bg-surface-page px-2 py-0.5"
              >3 · Review candidates</span
            >
          </div>
        </div>
      </template>

      <Column selection-mode="multiple" class="w-12" />

      <Column header="Host" class="min-w-64">
        <template #body="{ data }">
          <div class="min-w-0">
            <span
              class="font-mono text-body text-fg-strong block truncate"
              :title="data.host"
              >{{ data.host }}</span
            >
            <span
              class="text-caption text-fg-subtle inline-flex items-center gap-1 mt-0.5"
            >
              <i
                class="fas text-caption"
                :class="
                  data.source === 'history'
                    ? 'fa-clock-rotate-left'
                    : 'fa-keyboard'
                "
              ></i>
              {{ data.source === "history" ? "From history" : "Manual" }}
            </span>
          </div>
        </template>
      </Column>

      <Column header="Status" class="w-32">
        <template #body="{ data }">
          <Tag
            :value="statusLabel(data.status)"
            :severity="statusSeverity(data.status)"
          />
        </template>
      </Column>

      <Column header="Top match" class="min-w-56">
        <template #body="{ data }">
          <div
            v-if="data.matches.length > 0"
            class="flex flex-col gap-0.5 min-w-0"
          >
            <span
              class="text-body text-fg-default truncate"
              :title="topService(data)"
              >{{ topService(data) }}</span
            >
            <div class="flex items-center gap-1.5 flex-wrap">
              <Tag
                :value="confidenceTag(topConfidence(data))"
                :severity="confidenceSeverity(topConfidence(data))"
              />
              <span class="text-caption text-fg-subtle">
                {{ matchKindLabel(topKind(data)) }}
              </span>
            </div>
          </div>
          <span v-else class="text-caption text-fg-subtle">—</span>
        </template>
      </Column>

      <Column header="CNAME target" class="min-w-48">
        <template #body="{ data }">
          <template v-if="cnameCount(data) > 0">
            <span
              class="font-mono text-caption text-fg-muted block truncate"
              :title="cnameTitle(data)"
              >{{ cnameTarget(data) }}</span
            >
            <span
              v-if="cnameCount(data) > 1"
              class="text-caption text-fg-subtle"
              >+{{ cnameCount(data) - 1 }} in chain</span
            >
          </template>
          <span v-else class="text-caption text-fg-subtle">—</span>
        </template>
      </Column>

      <Column header="HTTP" class="w-20">
        <template #body="{ data }">
          <span
            v-if="httpCode(data) !== undefined"
            class="font-mono text-caption text-fg-default"
            >{{ httpCode(data) }}</span
          >
          <span v-else class="text-caption text-fg-subtle">—</span>
        </template>
      </Column>

      <Column header="Last scan" class="w-28">
        <template #body="{ data }">
          <span
            class="text-caption text-fg-muted"
            :title="
              data.lastScannedAt !== undefined
                ? formatDateTime(data.lastScannedAt)
                : undefined
            "
            >{{ formatAge(data.lastScannedAt) }}</span
          >
        </template>
      </Column>

      <Column header="" class="w-32">
        <template #body="{ data }">
          <div class="flex items-center justify-end gap-1">
            <Button
              v-if="data.matches.length > 0 && !data.findingCreated"
              icon="fas fa-flag"
              severity="contrast"
              text
              size="small"
              title="Create finding"
              aria-label="Create finding"
              :loading="creatingFindingHost === data.host"
              :disabled="creatingFindingHost !== undefined"
              @click.stop="createFinding(data)"
            />
            <i
              v-else-if="data.findingCreated"
              class="fas fa-flag text-caption text-fg-success px-2"
              title="Finding created"
            ></i>
            <Button
              icon="fas fa-play"
              severity="contrast"
              text
              size="small"
              title="Scan this host"
              aria-label="Scan this host"
              :loading="startingHost === data.host"
              :disabled="isScanning || startingHost !== undefined"
              @click.stop="scanHost(data)"
            />
            <Button
              icon="fas fa-eye"
              severity="contrast"
              text
              size="small"
              title="View details"
              aria-label="View details"
              @click.stop="openDetail(data)"
            />
          </div>
        </template>
      </Column>
    </DataTable>

    <HostDetailDialog
      :visible="detailHost !== undefined"
      :host="detailHost ?? ''"
      @update:visible="onDetailVisibility"
    />
  </div>
</template>
