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

  const dedupeKey = `takeover-radar:${record.host}:${match.serviceId}`;
  const title = `Potential subdomain takeover: ${record.host} (${match.service})`;

  const existing = await sdk.findings.get(dedupeKey);
  if (existing !== undefined) {
    if (!record.findingCreated) {
      const updated: HostRecord = {
        ...record,
        findingCreated: true,
        findingRequestId: existing.getRequestId(),
      };
      await repo.upsertHost(updated);
      sdk.api.send("scan:result", updated);
    }
    return { created: false, alreadyExists: true, title };
  }

  let request = await probeForFinding(sdk, record.host, config);
  if (request === undefined) {
    request = await saveDohEvidence(sdk, config, record.host);
  }
  if (request === undefined) {
    throw new Error(
      "Could not save an HTTP or DNS request as evidence because the host did not respond. Check connectivity and try again.",
    );
  }

  const finding = await sdk.findings.create({
    title,
    description: buildDescription(record, match),
    reporter: REPORTER,
    dedupeKey,
    request,
  });

  const updated: HostRecord = {
    ...record,
    findingCreated: true,
    findingRequestId: finding.getRequestId(),
  };
  await repo.upsertHost(updated);
  sdk.api.send("scan:result", updated);

  return { created: true, alreadyExists: false, title };
};
