import type { DefinePluginPackageSpec } from "@caido/sdk-shared";

import type { API } from "./api";
import type { Events } from "./events";

export { type Result, ok, err } from "./result";
export type { API } from "./api";
export type { Events } from "./events";
export type {
  AddHostsResult,
  Confidence,
  CreateFindingResult,
  DohProvider,
  HostDns,
  HostRecord,
  HostSource,
  HostStatus,
  HttpProbe,
  ImportHistoryResult,
  MatchKind,
  ScanProgress,
  ScanState,
  ScannerConfig,
  ServiceFingerprint,
  ServiceStatus,
  TakeoverMatch,
} from "./types";

export type Spec = DefinePluginPackageSpec<{
  manifestId: "takeover-radar";
  api: API;
  events: Events;
}>;
