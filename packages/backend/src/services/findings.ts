import type {
  CreateFindingResult,
  HostRecord,
  ScannerConfig,
  TakeoverMatch,
} from "shared";

import type { StoreRepository } from "../repositories/db";
import type { BackendSDK } from "../types";

import { saveDohEvidence } from "./doh";
import { probeForFinding } from "./probe";

const REPORTER = "Takeover Radar";
const REFERENCE_URL = "https://github.com/EdOverflow/can-i-take-over-xyz";

const kindLabel = (kind: TakeoverMatch["kind"]): string => {
  switch (kind) {
    case "nxdomain-cname":
      return "Dangling CNAME (target does not resolve)";
    case "dangling-cname":
      return "Dangling CNAME";
    case "http-fingerprint":
      return "HTTP fingerprint";
  }
};

const buildDescription = (record: HostRecord, match: TakeoverMatch): string => {
  const lines: string[] = [
    `Takeover Radar found a potential subdomain takeover on ${record.host}.`,
    "",
    `Service: ${match.service}`,
    `Status: ${match.serviceStatus === "vulnerable" ? "Vulnerable" : "Edge case"}`,
    `Confidence: ${match.confidence}`,
    `Detection: ${kindLabel(match.kind)}`,
    `Evidence: ${match.evidence}`,
  ];

  const cnameChain = record.dns?.cnameChain ?? [];
  if (cnameChain.length > 0) {
    lines.push(`CNAME chain: ${record.host} → ${cnameChain.join(" → ")}`);
  }
  const addresses = record.dns?.addresses ?? [];
  if (addresses.length > 0) {
    lines.push(`Resolved addresses: ${addresses.join(", ")}`);
  }
  const http = record.http.find((entry) => entry.status !== undefined);
  if (http !== undefined) {
    const parts = [`${http.url} → HTTP ${http.status}`];
    if (http.title !== undefined && http.title !== "") {
      parts.push(`title "${http.title}"`);
    }
    if (http.server !== undefined && http.server !== "") {
      parts.push(`server ${http.server}`);
    }
    lines.push(`HTTP probe: ${parts.join(", ")}`);
  }

  lines.push(
    `Remediation: ${match.remediation}`,
    `Reference: ${match.docs ?? REFERENCE_URL}`,
    "",
    "Verify ownership and authorization before registering any service. Takeover Radar never claims or registers hostnames.",
  );
  return lines.join("\n");
};

const markFindingCreated = async (
  sdk: BackendSDK,
  repo: StoreRepository,
  host: string,
  serviceId: string,
  requestId: string,
): Promise<void> => {
  const latest = await repo.getHost(host);
  if (latest === undefined || latest.matches[0]?.serviceId !== serviceId) {
    return;
  }
  if (latest.findingCreated && latest.findingRequestId === requestId) {
    return;
  }
  const updated: HostRecord = {
    ...latest,
    findingCreated: true,
    findingRequestId: requestId,
  };
  if (await repo.updateHost(updated)) {
    sdk.api.send("scan:result", updated);
  }
};

const ensureCurrentMatch = async (
  repo: StoreRepository,
  host: string,
  serviceId: string,
): Promise<HostRecord> => {
  const latest = await repo.getHost(host);
  if (latest === undefined) {
    throw new Error("Host is no longer on the radar");
  }
  if (latest.matches[0]?.serviceId !== serviceId) {
    throw new Error(
      "The top takeover match changed while creating the finding. Rescan the host and try again.",
    );
  }
  return latest;
};

export const findingDedupeKey = (host: string, serviceId: string): string =>
  `takeover-radar:${host}:${serviceId}`;

export const createFindingForHost = async (
  sdk: BackendSDK,
  repo: StoreRepository,
  record: HostRecord,
  config: ScannerConfig,
): Promise<CreateFindingResult> => {
  const match = record.matches[0];
  if (match === undefined) {
    throw new Error("No takeover match to report. Run a scan first.");
  }

  const dedupeKey = findingDedupeKey(record.host, match.serviceId);
  const title = `Potential subdomain takeover: ${record.host} (${match.service})`;

  const existing = await sdk.findings.get(dedupeKey);
  if (existing !== undefined) {
    await markFindingCreated(
      sdk,
      repo,
      record.host,
      match.serviceId,
      existing.getRequestId(),
    );
    return { created: false, alreadyExists: true, title };
  }

  await ensureCurrentMatch(repo, record.host, match.serviceId);

  let request = await probeForFinding(sdk, record.host, config);
  if (request === undefined && config.dnsEnabled) {
    request = await saveDohEvidence(sdk, config, record.host);
  }
  if (request === undefined) {
    throw new Error(
      config.dnsEnabled
        ? "Could not save an HTTP or DNS request as evidence because the host did not respond. Check connectivity and try again."
        : "Could not save an HTTP request as evidence because the host did not respond. Enable DNS lookups to allow a DoH query fallback, or check connectivity and try again.",
    );
  }

  const latest = await ensureCurrentMatch(repo, record.host, match.serviceId);
  const currentMatch = latest.matches[0] ?? match;
  const finding = await sdk.findings.create({
    title,
    description: buildDescription(latest, currentMatch),
    reporter: REPORTER,
    dedupeKey,
    request,
  });

  await markFindingCreated(
    sdk,
    repo,
    record.host,
    match.serviceId,
    finding.getRequestId(),
  );

  return { created: true, alreadyExists: false, title };
};
