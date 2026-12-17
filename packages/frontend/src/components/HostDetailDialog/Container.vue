<script setup lang="ts">
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import Tag from "primevue/tag";
import { computed, ref, watch } from "vue";

import { useSDK } from "@/plugins/sdk";
import {
  applyScanProgress,
  hosts,
  isScanning,
  progress,
  refreshHosts,
} from "@/state/radar";
import type { TagSeverity } from "@/utils/format";
import {
  confidenceLabel,
  confidenceSeverity,
  formatAge,
  matchKindLabel,
  serviceStatusLabel,
  statusLabel,
  statusSeverity,
} from "@/utils/format";

const { visible: visibleProp, host } = defineProps<{
  visible: boolean;
  host: string;
}>();
const emit = defineEmits<{
  "update:visible": [value: boolean];
}>();

const sdk = useSDK();
const rescanning = ref(false);
const creatingFinding = ref(false);
const removing = ref(false);
const confirmRemove = ref(false);

const visible = computed({
  get: () => visibleProp,
  set: (value: boolean) => emit("update:visible", value),
});

const record = computed(() => hosts.value.find((entry) => entry.host === host));

watch(
  () => visibleProp,
  (value) => {
    if (!value) {
      confirmRemove.value = false;
    }
  },
);

const lastScanLabel = computed(() => {
  const current = record.value;
  if (current === undefined || current.lastScannedAt === undefined) {
    return "never";
  }
  return formatAge(current.lastScannedAt).toLowerCase();
});

const httpSeverity = (status: number): TagSeverity => {
  if (status >= 200 && status < 300) {
    return "success";
  }
  if (status >= 300 && status < 400) {
    return "info";
  }
  if (status >= 400 && status < 500) {
    return "warn";
  }
  return "danger";
};

const rescan = async () => {
  const current = record.value;
  if (current === undefined || rescanning.value || isScanning.value) {
    return;
  }
  rescanning.value = true;
  try {
    const result = await sdk.backend.startScan([current.host]);
    if (result.kind === "Error") {
      sdk.window.showToast(result.error, { variant: "error" });
      return;
    }
    progress.value = applyScanProgress(progress.value, result.value);
    sdk.window.showToast(`Scanning ${current.host}`, { variant: "info" });
  } finally {
    rescanning.value = false;
  }
};

const createFinding = async () => {
  const current = record.value;
  if (current === undefined || creatingFinding.value) {
    return;
  }
  creatingFinding.value = true;
  try {
    const result = await sdk.backend.createFinding(current.host);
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
    creatingFinding.value = false;
  }
};

const removeHost = async () => {
  const current = record.value;
  if (current === undefined || removing.value) {
    return;
  }
  if (!confirmRemove.value) {
    confirmRemove.value = true;
    return;
  }
  removing.value = true;
  try {
    const result = await sdk.backend.removeHost(current.host);
    if (result.kind === "Error") {
      sdk.window.showToast(result.error, { variant: "error" });
      return;
    }
    await refreshHosts(sdk);
    sdk.window.showToast(`Removed ${current.host}`, { variant: "success" });
    visible.value = false;
  } finally {
    removing.value = false;
  }
};
</script>

<template>
  <Dialog
    v-model:visible="visible"
    class="w-256 max-w-full"
    :modal="true"
    :dismissable-mask="true"
  >
    <template #header>
      <div class="flex items-start gap-3 min-w-0">
        <span
          class="w-9 h-9 rounded border border-line-primary bg-surface-primary flex items-center justify-center shrink-0"
        >
          <i class="fas fa-satellite-dish text-body text-fg-primary"></i>
        </span>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-heading text-fg-strong truncate">{{ host }}</span>
            <Tag
              v-if="record !== undefined"
              :value="statusLabel(record.status)"
              :severity="statusSeverity(record.status)"
            />
            <Tag
              v-if="record?.findingCreated === true"
              value="Finding created"
              severity="success"
            />
          </div>
          <p class="text-caption text-fg-muted truncate">
            <template v-if="record !== undefined">
              {{
                record.source === "history"
                  ? "Imported from HTTP history"
                  : "Added manually"
              }}
              · Last scan {{ lastScanLabel }}
            </template>
            <template v-else
              >This host is no longer in the radar list.</template
            >
          </p>
        </div>
      </div>
    </template>

    <div
      v-if="record === undefined"
      class="flex flex-col items-center gap-2 py-12"
    >
      <i class="fas fa-inbox text-title text-fg-subtle"></i>
      <span class="text-body text-fg-muted">Host not found</span>
    </div>

    <div v-else class="max-h-160 overflow-y-auto flex flex-col gap-4 pr-1">
      <section class="flex flex-col gap-2">
        <h3 class="text-caption text-fg-muted uppercase tracking-wide">
          Takeover matches ({{ record.matches.length }})
        </h3>
        <div
          v-for="match in record.matches"
          :key="match.serviceId"
          class="rounded border bg-surface-page p-3 flex flex-col gap-2"
          :class="
            match.confidence === 'high'
              ? 'border-line-danger'
              : match.confidence === 'medium'
                ? 'border-line-warn'
                : 'border-line-subtle'
          "
        >
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-heading text-fg-strong">{{ match.service }}</span>
            <Tag
              :value="confidenceLabel(match.confidence)"
              :severity="confidenceSeverity(match.confidence)"
            />
            <Tag
              :value="serviceStatusLabel(match.serviceStatus)"
              :severity="
                match.serviceStatus === 'vulnerable' ? 'danger' : 'warn'
              "
            />
            <span class="text-caption text-fg-subtle ml-auto">
              {{ matchKindLabel(match.kind) }}
            </span>
          </div>
          <p class="text-body text-fg-default break-words">
            {{ match.evidence }}
          </p>
          <p
            v-if="match.fingerprint !== undefined"
            class="text-caption text-fg-muted"
          >
            Fingerprint:
            <span class="font-mono">{{ match.fingerprint }}</span>
          </p>
          <div
            class="rounded border border-line-subtle bg-surface-subtle px-3 py-2"
          >
            <p class="text-caption text-fg-muted">
              <i class="fas fa-screwdriver-wrench mr-1"></i>Remediation
            </p>
            <p class="text-body text-fg-default mt-0.5">
              {{ match.remediation }}
            </p>
          </div>
          <a
            v-if="match.docs !== undefined"
            :href="match.docs"
            target="_blank"
            rel="noopener noreferrer"
            class="text-caption text-fg-link hover:underline inline-flex items-center gap-1 w-fit"
          >
            <i class="fas fa-arrow-up-right-from-square"></i>
            Reference documentation
          </a>
        </div>
        <div
          v-if="record.matches.length === 0"
          class="flex items-center gap-2 rounded border border-line-subtle bg-surface-page px-3 py-2.5"
        >
          <i class="fas fa-circle-check text-body text-fg-subtle"></i>
          <span class="text-body text-fg-muted">
            No takeover indicators matched this host.
          </span>
        </div>
      </section>

      <section v-if="record.notes.length > 0" class="flex flex-col gap-1.5">
        <h3 class="text-caption text-fg-muted uppercase tracking-wide">
          Notes
        </h3>
        <ul class="flex flex-col gap-1">
          <li
            v-for="(note, index) in record.notes"
            :key="index"
            class="flex items-start gap-2 text-caption text-fg-muted"
          >
            <i class="fas fa-circle-info text-fg-subtle mt-0.5"></i>
            <span class="break-words">{{ note }}</span>
          </li>
        </ul>
      </section>

      <section class="flex flex-col gap-1.5">
        <h3 class="text-caption text-fg-muted uppercase tracking-wide">
          DNS evidence
        </h3>
        <div
          v-if="record.dns === undefined"
          class="text-caption text-fg-subtle"
        >
          Not scanned yet.
        </div>
        <div
          v-else
          class="rounded border border-line-subtle bg-surface-page p-3 flex flex-col gap-2.5"
        >
          <div v-if="record.dns.cnameChain.length > 0">
            <p class="text-caption text-fg-muted mb-1">CNAME chain</p>
            <div
              class="flex items-center gap-x-1.5 gap-y-1 flex-wrap font-mono text-caption text-fg-default"
            >
              <span class="break-all">{{ host }}</span>
              <template
                v-for="(target, index) in record.dns.cnameChain"
                :key="target + index"
              >
                <i class="fas fa-arrow-right text-fg-subtle"></i>
                <span class="break-all">{{ target }}</span>
              </template>
            </div>
          </div>
          <div v-if="record.dns.addresses.length > 0">
            <p class="text-caption text-fg-muted mb-1">Resolved addresses</p>
            <div class="flex items-center gap-1.5 flex-wrap">
              <span
                v-for="address in record.dns.addresses"
                :key="address"
                class="rounded border border-line-subtle bg-surface-subtle px-1.5 py-0.5 font-mono text-caption text-fg-default"
                >{{ address }}</span
              >
            </div>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <Tag
              v-if="record.dns.nxdomain"
              value="Hostname NXDOMAIN"
              severity="danger"
            />
            <Tag
              v-if="record.dns.targetNxdomain"
              value="CNAME target NXDOMAIN"
              severity="danger"
            />
            <Tag
              v-if="record.dns.wildcard"
              value="Wildcard DNS"
              severity="warn"
            />
            <Tag
              v-if="record.dns.error !== undefined"
              :value="`DNS error: ${record.dns.error}`"
              severity="danger"
            />
            <span
              v-if="
                record.dns.cnameChain.length === 0 &&
                record.dns.addresses.length === 0 &&
                !record.dns.nxdomain &&
                !record.dns.wildcard &&
                record.dns.error === undefined
              "
              class="text-caption text-fg-subtle"
            >
              No CNAME or address records returned.
            </span>
          </div>
        </div>
      </section>

      <section class="flex flex-col gap-1.5">
        <h3 class="text-caption text-fg-muted uppercase tracking-wide">
          HTTP evidence
        </h3>
        <div
          v-if="record.http.length === 0"
          class="text-caption text-fg-subtle"
        >
          No HTTP probe was sent.
        </div>
        <div v-else class="flex flex-col gap-2">
          <div
            v-for="probe in record.http"
            :key="probe.url"
            class="rounded border border-line-subtle bg-surface-page p-3 flex flex-col gap-1.5"
          >
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-mono text-caption text-fg-default break-all">{{
                probe.url
              }}</span>
              <Tag
                v-if="probe.status !== undefined"
                :value="`HTTP ${probe.status}`"
                :severity="httpSeverity(probe.status)"
              />
              <span v-else class="text-caption text-fg-danger">
                Request failed
              </span>
            </div>
            <p
              v-if="probe.title !== undefined && probe.title !== ''"
              class="text-caption text-fg-muted"
            >
              Title: <span class="text-fg-default">{{ probe.title }}</span>
            </p>
            <p
              v-if="
                probe.server !== undefined || probe.contentType !== undefined
              "
              class="text-caption text-fg-subtle font-mono break-all"
            >
              {{
                [probe.server, probe.contentType].filter(Boolean).join(" · ")
              }}
            </p>
            <p
              v-if="probe.error !== undefined"
              class="text-caption text-fg-danger break-words"
            >
              {{ probe.error }}
            </p>
          </div>
        </div>
      </section>
    </div>

    <template #footer>
      <div class="flex items-center gap-2 w-full flex-wrap">
        <Button
          v-if="record !== undefined"
          :label="confirmRemove ? 'Confirm remove' : 'Remove host'"
          icon="fas fa-trash"
          severity="danger"
          text
          size="small"
          :loading="removing"
          :disabled="removing"
          @click="removeHost"
        />
        <span
          v-if="record?.findingRequestId !== undefined"
          class="text-caption text-fg-subtle font-mono"
          >Saved request #{{ record.findingRequestId }}</span
        >
        <div class="ml-auto flex items-center gap-2">
          <Button
            label="Close"
            severity="contrast"
            text
            @click="visible = false"
          />
          <template v-if="record !== undefined">
            <Button
              label="Rescan host"
              icon="fas fa-rotate-right"
              severity="contrast"
              outlined
              :loading="rescanning"
              :disabled="rescanning || isScanning"
              @click="rescan"
            />
            <Button
              v-if="!record.findingCreated"
              label="Create finding"
              icon="fas fa-flag"
              severity="secondary"
              :loading="creatingFinding"
              :disabled="creatingFinding || record.matches.length === 0"
              title="Report this match through Caido findings"
              @click="createFinding"
            />
            <Button
              v-else
              label="Finding created"
              icon="fas fa-check"
              severity="success"
              outlined
              disabled
            />
          </template>
        </div>
      </div>
    </template>
  </Dialog>
</template>
