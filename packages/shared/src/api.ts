import type { Result } from "./result";
import type {
  AddHostsResult,
  CreateFindingResult,
  HostRecord,
  ImportHistoryResult,
  ScannerConfig,
  ScanProgress,
} from "./types";

export type API = {
  getConfig: () => Promise<Result<ScannerConfig>>;
  updateConfig: (
    updates: Partial<ScannerConfig>,
  ) => Promise<Result<ScannerConfig>>;
  listHosts: () => Promise<Result<HostRecord[]>>;
  addHosts: (input: string) => Promise<Result<AddHostsResult>>;
  importFromHistory: () => Promise<Result<ImportHistoryResult>>;
  removeHost: (host: string) => Promise<Result<void>>;
  clearHosts: () => Promise<Result<void>>;
  startScan: (hosts?: string[]) => Promise<Result<ScanProgress>>;
  cancelScan: () => Promise<Result<void>>;
  getProgress: () => Promise<Result<ScanProgress>>;
  createFinding: (host: string) => Promise<Result<CreateFindingResult>>;
};
