<script setup lang="ts">
import Splitter from "primevue/splitter";
import SplitterPanel from "primevue/splitterpanel";
import { onMounted } from "vue";

import { ControlPanel } from "@/components/ControlPanel";
import { HostsTable } from "@/components/HostsTable";
import { ProgressPanel } from "@/components/ProgressPanel";
import { useSDK } from "@/plugins/sdk";
import { isScanning, refreshAll } from "@/state/radar";

const sdk = useSDK();

const configPanelStyle = { minWidth: "360px" };

onMounted(() => {
  void refreshAll(sdk);
});
</script>

<template>
  <div class="h-full flex flex-col bg-surface-page min-h-0">
    <header
      class="shrink-0 flex items-center gap-3 px-4 py-3 border-b border-line-subtle bg-surface-subtle"
    >
      <span
        class="w-10 h-10 rounded border border-line-primary bg-surface-primary flex items-center justify-center shrink-0"
      >
        <i class="fas fa-satellite-dish text-title text-fg-primary"></i>
      </span>
      <div class="min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <h1 class="text-title text-fg-strong">Takeover Radar</h1>
          <span
            class="rounded-full border border-line-subtle bg-surface-page px-1.5 text-caption font-mono text-fg-muted"
            >v1.0.0</span
          >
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
        <p class="text-caption text-fg-muted">
          Subdomain takeover detection for Caido
        </p>
      </div>
      <div
        class="ml-auto flex items-center gap-2 rounded border border-line-subtle bg-surface-page px-2.5 py-1.5 text-caption text-fg-muted"
      >
        <i class="fas fa-shield-halved text-fg-subtle"></i>
        Dangling CNAMEs, DNS checks and HTTP fingerprints
      </div>
    </header>

    <div class="flex-1 min-h-0 p-2">
      <Splitter
        layout="horizontal"
        class="h-full takeover-splitter"
        :gutter-size="8"
      >
        <SplitterPanel
          :size="28"
          :min="22"
          :max="38"
          class="h-full overflow-hidden min-w-80"
          :style="configPanelStyle"
        >
          <ControlPanel />
        </SplitterPanel>
        <SplitterPanel :size="72" :min="50" class="h-full min-w-0">
          <div class="h-full flex flex-col gap-2 min-h-0">
            <ProgressPanel />
            <HostsTable class="flex-1 min-h-0" />
          </div>
        </SplitterPanel>
      </Splitter>
    </div>
  </div>
</template>
