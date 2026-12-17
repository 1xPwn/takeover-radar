import {
  addHosts,
  cancelScan,
  clearHosts,
  createFinding,
  getConfig,
  getProgress,
  importFromHistory,
  listHosts,
  removeHost,
  startScan,
  updateConfig,
} from "./api";
import type { BackendSDK } from "./types";

export function init(sdk: BackendSDK) {
  sdk.api.register("getConfig", getConfig);
  sdk.api.register("updateConfig", updateConfig);
  sdk.api.register("listHosts", listHosts);
  sdk.api.register("addHosts", addHosts);
  sdk.api.register("importFromHistory", importFromHistory);
  sdk.api.register("removeHost", removeHost);
  sdk.api.register("clearHosts", clearHosts);
  sdk.api.register("startScan", startScan);
  sdk.api.register("cancelScan", cancelScan);
  sdk.api.register("getProgress", getProgress);
  sdk.api.register("createFinding", createFinding);
}
