import type { HostRecord, ScanProgress } from "./types";

export type Events = {
  "scan:progress": (progress: ScanProgress) => void;
  "scan:result": (record: HostRecord) => void;
  "hosts:changed": () => void;
};
