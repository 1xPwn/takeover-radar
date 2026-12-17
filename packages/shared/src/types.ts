export type Confidence = "high" | "medium" | "low";

export type HostStatus =
  "unscanned" | "clean" | "review" | "vulnerable" | "error";

export type HostSource = "history" | "manual";

export type ServiceStatus = "vulnerable" | "edge";

export type MatchKind =
  "nxdomain-cname" | "dangling-cname" | "http-fingerprint";

export type TakeoverMatch = {
  serviceId: string;
  service: string;
  serviceStatus: ServiceStatus;
  confidence: Confidence;
  kind: MatchKind;
  evidence: string;
  fingerprint?: string;
  httpStatus?: number;
  cnameTarget?: string;
  docs?: string;
  remediation: string;
};

export type HttpProbe = {
  url: string;
  scheme: "http" | "https";
  status?: number;
  title?: string;
  server?: string;
  contentType?: string;
  snippet?: string;
  error?: string;
};

export type HostDns = {
  cnameChain: string[];
  addresses: string[];
  nxdomain: boolean;
  targetNxdomain: boolean;
  wildcard: boolean;
  error?: string;
};

export type HostRecord = {
  host: string;
  source: HostSource;
  addedAt: number;
  status: HostStatus;
  lastScannedAt?: number;
  dns?: HostDns;
  http: HttpProbe[];
  matches: TakeoverMatch[];
  notes: string[];
  findingRequestId?: string;
  findingCreated: boolean;
};

export type DohProvider = "cloudflare" | "google" | "custom";

export type ScannerConfig = {
  dnsEnabled: boolean;
  dohProvider: DohProvider;
  customDohUrl: string;
  wildcardCheck: boolean;
  concurrency: number;
  timeoutMs: number;
  scopeOnly: boolean;
  includeEdgeCases: boolean;
};

export type ScanState =
  "idle" | "running" | "completed" | "cancelled" | "failed";

export type ScanProgress = {
  state: ScanState;
  total: number;
  done: number;
  vulnerable: number;
  review: number;
  errors: number;
  skipped: number;
  currentHost?: string;
  startedAt: number;
  finishedAt?: number;
  error?: string;
};

export type AddHostsResult = {
  added: number;
  duplicates: number;
  invalid: string[];
};

export type ImportHistoryResult = {
  found: number;
  added: number;
  outOfScope: number;
  noScope: boolean;
};

export type CreateFindingResult = {
  created: boolean;
  alreadyExists: boolean;
  title?: string;
};

export type ServiceFingerprint = {
  id: string;
  service: string;
  status: ServiceStatus;
  cnameSuffixes: string[];
  fingerprints: string[];
  httpStatus?: number;
  nxdomain: boolean;
  weakFingerprint: boolean;
  requiresCname?: boolean;
  statusFallback?: boolean;
  docs?: string;
  remediation: string;
};
