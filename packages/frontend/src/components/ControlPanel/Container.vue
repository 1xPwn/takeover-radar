<script setup lang="ts">
import Button from "primevue/button";
import InputNumber from "primevue/inputnumber";
import InputText from "primevue/inputtext";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import ToggleSwitch from "primevue/toggleswitch";
import type { DohProvider, ScannerConfig } from "shared";
import { computed, ref, watch } from "vue";

import { useSDK } from "@/plugins/sdk";
import { config, hosts, isScanning, refreshHosts } from "@/state/radar";

const sdk = useSDK();

const providerOptions: { label: string; value: DohProvider }[] = [
  { label: "Cloudflare DoH", value: "cloudflare" },
  { label: "Google Public DNS", value: "google" },
  { label: "Custom DoH endpoint", value: "custom" },
];

const fallbackSettings: ScannerConfig = {
  dnsEnabled: true,
  dohProvider: "cloudflare",
  customDohUrl: "",
  wildcardCheck: true,
  concurrency: 6,
  timeoutMs: 8000,
  scopeOnly: true,
  includeEdgeCases: true,
};

const form = ref<ScannerConfig>({ ...fallbackSettings });
const addText = ref("");
const adding = ref(false);
const importing = ref(false);
const saving = ref(false);
const invalidSample = ref<string[]>([]);

watch(
  config,
  (value) => {
    if (value !== undefined) {
      form.value = { ...value };
    }
  },
  { immediate: true },
);

const numberInputStyle = {
  width: "100%",
  minWidth: 0,
  paddingRight: "18px",
};

const numberInputPt = {
  incrementButton: { class: "w-4! min-w-4! flex-none!" },
  decrementButton: { class: "w-4! min-w-4! flex-none!" },
  incrementIcon: { class: "w-2.5! h-2.5!" },
  decrementIcon: { class: "w-2.5! h-2.5!" },
};

const customUrlProblem = computed(() => {
  if (form.value.dohProvider !== "custom") {
    return "";
  }
  const url = form.value.customDohUrl.trim();
  if (url === "") {
    return "Enter a DoH endpoint URL.";
  }
  if (!url.startsWith("https://") && !url.startsWith("http://")) {
    return "DoH URL must start with https:// or http://";
  }
  if (!url.includes("{name}") || !url.includes("{type}")) {
    return "URL must include {name} and {type} placeholders.";
  }
  return "";
});

const dirty = computed(() => {
  const current = config.value;
  if (current === undefined) {
    return false;
  }
  return (
    form.value.dnsEnabled !== current.dnsEnabled ||
    form.value.dohProvider !== current.dohProvider ||
    form.value.customDohUrl !== current.customDohUrl ||
    form.value.wildcardCheck !== current.wildcardCheck ||
    form.value.concurrency !== current.concurrency ||
    form.value.timeoutMs !== current.timeoutMs ||
    form.value.scopeOnly !== current.scopeOnly ||
    form.value.includeEdgeCases !== current.includeEdgeCases
  );
});

const addHosts = async () => {
  if (adding.value) {
    return;
  }
  adding.value = true;
  try {
    const result = await sdk.backend.addHosts(addText.value);
    if (result.kind === "Error") {
      sdk.window.showToast(result.error, { variant: "error" });
      return;
    }
    const value = result.value;
    const parts = [`Added ${value.added}`];
    if (value.duplicates > 0) {
      parts.push(
        `${value.duplicates} duplicate${value.duplicates === 1 ? "" : "s"}`,
      );
    }
    if (value.invalid.length > 0) {
      parts.push(
        `${value.invalid.length} invalid entr${value.invalid.length === 1 ? "y" : "ies"}`,
      );
    }
    sdk.window.showToast(parts.join(" · "), {
      variant: value.added > 0 ? "success" : "info",
    });
    invalidSample.value = value.invalid.slice(0, 4);
    addText.value = value.invalid.length > 0 ? value.invalid.join("\n") : "";
    await refreshHosts(sdk);
  } finally {
    adding.value = false;
  }
};

const importHistory = async () => {
  if (importing.value) {
    return;
  }
  importing.value = true;
  try {
    const result = await sdk.backend.importFromHistory();
    if (result.kind === "Error") {
      sdk.window.showToast(result.error, { variant: "error" });
      return;
    }
    const value = result.value;
    if (value.found === 0) {
      sdk.window.showToast("No hosts found in the HTTP history", {
        variant: "info",
      });
    } else {
      const parts = [
        `Found ${value.found} host${value.found === 1 ? "" : "s"}`,
        `added ${value.added}`,
      ];
      if (value.outOfScope > 0) {
        parts.push(`${value.outOfScope} out of scope`);
      }
      sdk.window.showToast(parts.join(" · "), { variant: "success" });
      if (value.noScope) {
        sdk.window.showToast(
          "No Caido scope is defined, so every history host was imported.",
          { variant: "info" },
        );
      }
    }
    await refreshHosts(sdk);
  } finally {
    importing.value = false;
  }
};

const saveSettings = async () => {
  if (saving.value) {
    return;
  }
  saving.value = true;
  try {
    const result = await sdk.backend.updateConfig({
      ...form.value,
      customDohUrl: form.value.customDohUrl.trim(),
    });
    if (result.kind === "Error") {
      sdk.window.showToast(result.error, { variant: "error" });
      return;
    }
    config.value = result.value;
    form.value = { ...result.value };
    sdk.window.showToast("Settings saved", { variant: "success" });
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <div
    class="h-full min-h-0 flex flex-col rounded border border-line-subtle bg-surface-subtle overflow-hidden"
  >
    <div class="shrink-0 px-3 py-2.5 border-b border-line-subtle">
      <h2 class="text-heading text-fg-strong">Radar controls</h2>
      <p class="text-caption text-fg-muted">
        Add hosts, import traffic and tune the scan.
      </p>
    </div>

    <div class="flex-1 min-h-0 overflow-y-auto px-3 py-3 flex flex-col gap-4">
      <section class="flex flex-col gap-2">
        <div class="flex items-center gap-2">
          <span
            class="w-5 h-5 rounded-full border border-line-subtle bg-surface-page text-caption font-mono text-fg-muted flex items-center justify-center shrink-0"
            >1</span
          >
          <span class="text-caption text-fg-muted">Hosts</span>
        </div>
        <Textarea
          v-model="addText"
          placeholder="example.com&#10;api.example.com"
          :rows="4"
          class="w-full font-mono"
          aria-label="Hosts to add"
          :disabled="adding"
        />
        <p class="text-caption text-fg-subtle">
          One hostname or URL per line. Duplicates are skipped automatically.
        </p>
        <div
          v-if="invalidSample.length > 0"
          class="flex items-start gap-2 rounded border border-line-danger bg-surface-danger px-3 py-2"
        >
          <i
            class="fas fa-triangle-exclamation text-caption text-fg-danger mt-0.5"
          ></i>
          <div class="min-w-0 text-caption text-fg-danger">
            <p>Ignored invalid entries:</p>
            <p class="font-mono break-all">
              {{ invalidSample.join(", ") }}
            </p>
          </div>
        </div>
        <Button
          label="Add hosts"
          icon="fas fa-plus"
          severity="contrast"
          outlined
          class="w-full"
          :loading="adding"
          :disabled="addText.trim() === '' || adding"
          @click="addHosts"
        />
      </section>

      <section class="flex flex-col gap-2">
        <div class="flex items-center gap-2">
          <span
            class="w-5 h-5 rounded-full border border-line-subtle bg-surface-page text-caption font-mono text-fg-muted flex items-center justify-center shrink-0"
            >2</span
          >
          <span class="text-caption text-fg-muted">HTTP history</span>
        </div>
        <p class="text-caption text-fg-subtle">
          Collect every unique hostname from this project's requests.
        </p>
        <Button
          label="Import from history"
          icon="fas fa-clock-rotate-left"
          severity="contrast"
          outlined
          class="w-full"
          :loading="importing"
          :disabled="importing || isScanning"
          @click="importHistory"
        />
      </section>

      <section class="flex flex-col gap-2">
        <div class="flex items-center gap-2">
          <span
            class="w-5 h-5 rounded-full border border-line-subtle bg-surface-page text-caption font-mono text-fg-muted flex items-center justify-center shrink-0"
            >3</span
          >
          <span class="text-caption text-fg-muted">Scan settings</span>
        </div>

        <div
          class="rounded border border-line-subtle bg-surface-page overflow-clip"
        >
          <div
            class="flex items-center gap-3 px-3 py-2.5 border-b border-line-subtle"
          >
            <i
              class="fas fa-network-wired text-caption text-fg-subtle w-4 text-center"
            ></i>
            <div class="flex-1 min-w-0">
              <p class="text-body text-fg-default">DNS lookups</p>
              <p class="text-caption text-fg-subtle">
                Resolve CNAME chains over DoH
              </p>
            </div>
            <ToggleSwitch v-model="form.dnsEnabled" aria-label="DNS lookups" />
          </div>

          <div
            v-if="form.dnsEnabled"
            class="flex flex-col gap-1.5 px-3 py-2.5 border-b border-line-subtle"
          >
            <div class="flex items-center gap-3">
              <i
                class="fas fa-server text-caption text-fg-subtle w-4 text-center"
              ></i>
              <div class="flex-1 min-w-0">
                <p class="text-body text-fg-default">DoH provider</p>
                <p class="text-caption text-fg-subtle">
                  Resolver used for DNS queries
                </p>
              </div>
              <Select
                v-model="form.dohProvider"
                :options="providerOptions"
                option-label="label"
                option-value="value"
                class="w-44 shrink-0"
                aria-label="DoH provider"
              />
            </div>
            <div
              v-if="form.dohProvider === 'custom'"
              class="flex flex-col gap-1 mt-1"
            >
              <InputText
                v-model="form.customDohUrl"
                placeholder="https://dns.example.com/dns-query?name={name}&type={type}"
                class="w-full"
                aria-label="Custom DoH URL"
              />
              <span
                class="text-caption"
                :class="
                  customUrlProblem === '' ? 'text-fg-subtle' : 'text-fg-danger'
                "
              >
                {{
                  customUrlProblem === ""
                    ? "Use {name} and {type} as placeholders."
                    : customUrlProblem
                }}
              </span>
            </div>
          </div>

          <div
            class="flex items-center gap-3 px-3 py-2.5 border-b border-line-subtle"
          >
            <i
              class="fas fa-globe text-caption text-fg-subtle w-4 text-center"
            ></i>
            <div class="flex-1 min-w-0">
              <p class="text-body text-fg-default">Wildcard check</p>
              <p class="text-caption text-fg-subtle">
                Lower confidence when the zone resolves wildcards
              </p>
            </div>
            <ToggleSwitch
              v-model="form.wildcardCheck"
              :disabled="!form.dnsEnabled"
              aria-label="Wildcard check"
            />
          </div>

          <div
            class="flex items-center gap-3 px-3 py-2.5 border-b border-line-subtle"
          >
            <i
              class="fas fa-scale-balanced text-caption text-fg-subtle w-4 text-center"
            ></i>
            <div class="flex-1 min-w-0">
              <p class="text-body text-fg-default">Edge-case services</p>
              <p class="text-caption text-fg-subtle">
                Include services that need extra verification
              </p>
            </div>
            <ToggleSwitch
              v-model="form.includeEdgeCases"
              aria-label="Include edge-case services"
            />
          </div>

          <div
            class="flex items-center gap-3 px-3 py-2.5 border-b border-line-subtle"
          >
            <i
              class="fas fa-crosshairs text-caption text-fg-subtle w-4 text-center"
            ></i>
            <div class="flex-1 min-w-0">
              <p class="text-body text-fg-default">Scope only</p>
              <p class="text-caption text-fg-subtle">
                Limit imports and scans to Caido scope
              </p>
            </div>
            <ToggleSwitch v-model="form.scopeOnly" aria-label="Scope only" />
          </div>

          <div
            class="flex items-center gap-3 px-3 py-2.5 border-b border-line-subtle"
          >
            <i
              class="fas fa-bolt text-caption text-fg-subtle w-4 text-center"
            ></i>
            <div class="flex-1 min-w-0">
              <p class="text-body text-fg-default">Concurrency</p>
              <p class="text-caption text-fg-subtle">Hosts scanned at once</p>
            </div>
            <InputNumber
              v-model="form.concurrency"
              :min="1"
              :max="16"
              show-buttons
              :step="1"
              class="compact-number w-16 shrink-0"
              :input-style="numberInputStyle"
              :pt="numberInputPt"
              aria-label="Concurrency"
            />
          </div>

          <div class="flex items-center gap-3 px-3 py-2.5">
            <i
              class="fas fa-stopwatch text-caption text-fg-subtle w-4 text-center"
            ></i>
            <div class="flex-1 min-w-0">
              <p class="text-body text-fg-default">Timeout</p>
              <p class="text-caption text-fg-subtle">Per DNS/HTTP request</p>
            </div>
            <InputNumber
              v-model="form.timeoutMs"
              :min="2000"
              :max="30000"
              show-buttons
              :step="1000"
              class="compact-number w-16 shrink-0"
              :input-style="numberInputStyle"
              :pt="numberInputPt"
              aria-label="Request timeout in milliseconds"
            />
          </div>
        </div>
        <p class="text-caption text-fg-subtle">Timeout is in milliseconds.</p>
      </section>
    </div>

    <div class="shrink-0 border-t border-line-subtle px-3 py-3">
      <div v-if="dirty" class="flex flex-col gap-2">
        <Button
          label="Save settings"
          icon="fas fa-floppy-disk"
          severity="secondary"
          class="w-full"
          :loading="saving"
          :disabled="saving || customUrlProblem !== ''"
          @click="saveSettings"
        />
        <p
          class="text-caption text-center"
          :class="customUrlProblem !== '' ? 'text-fg-danger' : 'text-fg-subtle'"
        >
          {{
            customUrlProblem !== ""
              ? customUrlProblem
              : "Unsaved changes apply to the next scan."
          }}
        </p>
      </div>
      <template v-else>
        <p class="text-caption text-fg-subtle text-center">
          <i class="fas fa-shield-halved mr-1"></i>
          Root GET probes and DNS lookups only — nothing is ever registered.
        </p>
        <p
          v-if="hosts.length > 0"
          class="text-caption text-fg-subtle text-center mt-1"
        >
          {{ hosts.length }} host{{ hosts.length === 1 ? "" : "s" }} on the
          radar
        </p>
      </template>
    </div>
  </div>
</template>
