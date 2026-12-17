import { Classic } from "@caido/primevue";
import PrimeVue from "primevue/config";
import { createApp } from "vue";

import { SDKPlugin } from "./plugins/sdk";
import { refreshAll, refreshHosts, wireRadarEvents } from "./state/radar";
import "./styles/index.css";
import type { FrontendSDK } from "./types";
import App from "./views/App.vue";

const addHostsFromContext = async (
  sdk: FrontendSDK,
  hostnames: string[],
): Promise<void> => {
  const unique = [...new Set(hostnames.filter((host) => host.trim() !== ""))];
  if (unique.length === 0) {
    return;
  }
  const result = await sdk.backend.addHosts(unique.join("\n"));
  if (result.kind === "Error") {
    sdk.window.showToast(result.error, { variant: "error" });
    return;
  }
  const value = result.value;
  const parts = [`Added ${value.added} host${value.added === 1 ? "" : "s"}`];
  if (value.duplicates > 0) {
    parts.push(`${value.duplicates} already on the radar`);
  }
  sdk.window.showToast(parts.join(" · "), {
    variant: value.added > 0 ? "success" : "info",
  });
  await refreshHosts(sdk);
  sdk.navigation.goTo("/takeover-radar");
};

export const init = (sdk: FrontendSDK) => {
  const app = createApp(App);

  app.use(PrimeVue, {
    unstyled: true,
    pt: Classic,
  });

  app.use(SDKPlugin, sdk);

  const root = document.createElement("div");
  Object.assign(root.style, {
    height: "100%",
    width: "100%",
  });
  root.id = "plugin--takeover-radar";

  app.mount(root);

  sdk.navigation.addPage("/takeover-radar", {
    body: root,
  });

  sdk.sidebar.registerItem("Takeover Radar", "/takeover-radar", {
    icon: "fas fa-satellite-dish",
  });

  wireRadarEvents(sdk);

  sdk.navigation.onPageChange((event) => {
    if (event.path === "/takeover-radar") {
      void refreshAll(sdk);
    }
  });

  sdk.commands.register("takeover-radar-open", {
    name: "Open Takeover Radar",
    group: "Takeover Radar",
    run: () => {
      sdk.navigation.goTo("/takeover-radar");
    },
  });

  sdk.commands.register("takeover-radar-add-row", {
    name: "Add host to Takeover Radar",
    group: "Takeover Radar",
    when: (context) =>
      context.type === "RequestRowContext" && context.requests.length > 0,
    run: async (context) => {
      if (context.type !== "RequestRowContext") {
        return;
      }
      await addHostsFromContext(
        sdk,
        context.requests.map((request) => request.host),
      );
    },
  });

  sdk.commands.register("takeover-radar-add-request", {
    name: "Add host to Takeover Radar",
    group: "Takeover Radar",
    when: (context) => context.type === "RequestContext",
    run: async (context) => {
      if (context.type !== "RequestContext") {
        return;
      }
      await addHostsFromContext(sdk, [context.request.host]);
    },
  });

  sdk.commands.register("takeover-radar-add-response", {
    name: "Add host to Takeover Radar",
    group: "Takeover Radar",
    when: (context) => context.type === "ResponseContext",
    run: async (context) => {
      if (context.type !== "ResponseContext") {
        return;
      }
      await addHostsFromContext(sdk, [context.request.host]);
    },
  });

  sdk.menu.registerItem({
    type: "RequestRow",
    commandId: "takeover-radar-add-row",
    leadingIcon: "fas fa-satellite-dish",
  });

  sdk.menu.registerItem({
    type: "Request",
    commandId: "takeover-radar-add-request",
    leadingIcon: "fas fa-satellite-dish",
  });

  sdk.menu.registerItem({
    type: "Response",
    commandId: "takeover-radar-add-response",
    leadingIcon: "fas fa-satellite-dish",
  });

  sdk.commandPalette.register("takeover-radar-open");
};
