import type {
  Confidence,
  HostDns,
  HostRecord,
  HostStatus,
  Result,
  ScannerConfig,
  ScanProgress,
  ServiceFingerprint,
  TakeoverMatch,
} from "shared";
import { err, ok } from "shared";

import type { StoreRepository } from "../repositories/db";
import type { BackendSDK } from "../types";
import { registrableZone } from "../utils/hosts";

import { loadConfig } from "./config";
import { emptyDns, resolveHostDns, type WildcardCache } from "./doh";
import { findingDedupeKey } from "./findings";
import {
  confidenceWeight,
  downgradeConfidence,
  findCnameTarget,
  findFingerprintMatch,
} from "./fingerprints";
import { probeHost, type ProbeResult } from "./probe";

const PROGRESS_INTERVAL_MS = 100;

type ActiveScan = {
  progress: ScanProgress;
  hosts: string[];
  cursor: number;
  cancelled: boolean;
  lastEmit: number;
  wildcardCache: WildcardCache;
};

type Evaluation = {
  matches: TakeoverMatch[];
  notes: string[];
  danglingCname: boolean;
};

const idleProgress = (): ScanProgress => ({
  state: "idle",
  total: 0,
  done: 0,
  vulnerable: 0,
  review: 0,
  errors: 0,
  skipped: 0,
  startedAt: 0,
});

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const resolveFindingState = async (
  sdk: BackendSDK,
  existing: HostRecord,
  host: string,
  topMatch: TakeoverMatch | undefined,
): Promise<{ findingCreated: boolean; findingRequestId?: string }> => {
  if (topMatch === undefined) {
    return { findingCreated: false };
  }
  try {
    const finding = await sdk.findings.get(
      findingDedupeKey(host, topMatch.serviceId),
    );
    if (finding === undefined) {
      return { findingCreated: false };
    }
    return {
      findingCreated: true,
      findingRequestId: finding.getRequestId(),
    };
  } catch {
    const sameTop = existing.matches[0]?.serviceId === topMatch.serviceId;
    if (sameTop && existing.findingCreated) {
      return {
        findingCreated: true,
        findingRequestId: existing.findingRequestId,
      };
    }
    return { findingCreated: false };
  }
};

const evaluateHost = (
  host: string,
  dns: HostDns,
  probes: ProbeResult[],
  services: ServiceFingerprint[],
  config: ScannerConfig,
): Evaluation => {
  const notes: string[] = [];
  if (!config.dnsEnabled) {
    notes.push(
      "DNS lookups are disabled; CNAME and NXDOMAIN detection were skipped.",
    );
  }
  if (dns.error !== undefined) {
    notes.push(`DNS lookup failed: ${dns.error}`);
  }
  if (dns.wildcard) {
    notes.push(
      "Wildcard DNS resolves for this zone; confidence was reduced by one level.",
    );
  }

  const dnsAvailable = config.dnsEnabled && dns.error === undefined;
  const unresolved = dnsAvailable && dns.addresses.length === 0;
  if (unresolved) {
    if (dns.targetNxdomain) {
      notes.push(
        "HTTP probe skipped because the CNAME target does not resolve (NXDOMAIN or NODATA).",
      );
    } else if (dns.cnameChain.length > 0) {
      notes.push(
        "HTTP probe skipped because the CNAME target has no A/AAAA records.",
      );
    } else if (dns.nxdomain) {
      notes.push(
        "HTTP probe skipped because the hostname does not resolve (NXDOMAIN).",
      );
    } else {
      notes.push(
        "HTTP probe skipped because DNS returned no A/AAAA records (NODATA).",
      );
    }
  }

  const matches: TakeoverMatch[] = [];

  for (const service of services) {
    if (service.status === "edge" && !config.includeEdgeCases) {
      continue;
    }
    const cnameTarget = dnsAvailable
      ? findCnameTarget(service, dns.cnameChain)
      : undefined;
    const fingerprintMatch = findFingerprintMatch(service, probes, cnameTarget);

    let match: TakeoverMatch | undefined;

    if (cnameTarget !== undefined && service.nxdomain && dns.targetNxdomain) {
      const confidence: Confidence = dns.wildcard ? "medium" : "high";
      match = {
        serviceId: service.id,
        service: service.service,
        serviceStatus: service.status,
        confidence,
        kind: "nxdomain-cname",
        evidence: `CNAME points to ${cnameTarget}, which has no A/AAAA records (NXDOMAIN or NODATA). Unclaimed ${service.service} hostnames do not resolve.`,
        cnameTarget,
        docs: service.docs,
        remediation: service.remediation,
      };
    } else if (fingerprintMatch !== undefined) {
      const status = fingerprintMatch.probe.probe.status;
      let confidence: Confidence;
      if (fingerprintMatch.statusFallback) {
        confidence = "low";
      } else if (cnameTarget !== undefined) {
        // Two independent signals line up: the DNS chain points at the
        // service and the service returns its unclaimed-resource page.
        confidence = service.weakFingerprint ? "medium" : "high";
      } else {
        // A fingerprint without the matching CNAME is only a lead to review;
        // weak/generic markers never reach this branch.
        confidence = "medium";
      }
      if (dns.wildcard) {
        confidence = downgradeConfidence(confidence);
      }
      const snippet =
        fingerprintMatch.snippet !== "" ? `: ${fingerprintMatch.snippet}` : ".";
      const evidence = fingerprintMatch.statusFallback
        ? `HTTP probe to ${fingerprintMatch.probe.probe.url} returned expected status ${status ?? "unknown"} for an unclaimed ${service.service} hostname; CNAME confirms the service.`
        : `HTTP probe to ${fingerprintMatch.probe.probe.url} (status ${status ?? "unknown"}) matched "${fingerprintMatch.fingerprint}"${snippet}`;
      match = {
        serviceId: service.id,
        service: service.service,
        serviceStatus: service.status,
        confidence,
        kind: "http-fingerprint",
        evidence,
        fingerprint: fingerprintMatch.fingerprint,
        httpStatus: status,
        cnameTarget,
        docs: service.docs,
        remediation: service.remediation,
      };
    } else if (
      cnameTarget !== undefined &&
      dns.targetNxdomain &&
      !service.weakFingerprint
    ) {
      const confidence: Confidence = dns.wildcard ? "low" : "medium";
      match = {
        serviceId: service.id,
        service: service.service,
        serviceStatus: service.status,
        confidence,
        kind: "dangling-cname",
        evidence: `CNAME points to ${cnameTarget}, which has no A/AAAA records (NXDOMAIN or NODATA). The hostname belongs to ${service.service}; verify whether it can be reclaimed.`,
        cnameTarget,
        docs: service.docs,
        remediation: service.remediation,
      };
    }

    if (match !== undefined) {
      matches.push(match);
    }
  }

  matches.sort(
    (left, right) =>
      confidenceWeight(right.confidence) - confidenceWeight(left.confidence),
  );

  const finalCnameTarget =
    dns.cnameChain[dns.cnameChain.length - 1] ?? dns.cnameChain[0];
  const externalCnameTarget =
    finalCnameTarget !== undefined &&
    finalCnameTarget.includes(".") &&
    registrableZone(finalCnameTarget) !== registrableZone(host);
  const danglingCname =
    matches.length === 0 &&
    dnsAvailable &&
    dns.cnameChain.length > 0 &&
    dns.targetNxdomain &&
    externalCnameTarget;
  if (danglingCname && finalCnameTarget !== undefined) {
    notes.push(
      `CNAME points to ${finalCnameTarget}, which does not resolve, but no high-confidence service match was found.`,
    );
  } else if (
    matches.length === 0 &&
    dnsAvailable &&
    dns.cnameChain.length > 0 &&
    dns.targetNxdomain &&
    finalCnameTarget !== undefined &&
    !externalCnameTarget
  ) {
    notes.push(
      `CNAME points to ${finalCnameTarget}, which does not resolve, but the target stays inside this host's registrable domain and is not an external takeover lead.`,
    );
  }

  const probeErrors = probes.filter((entry) => entry.probe.error !== undefined);
  if (probes.length > 0 && probeErrors.length === probes.length) {
    const first = probeErrors[0]?.probe.error;
    notes.push(`HTTP probing failed: ${first ?? "unknown error"}`);
  }

  return { matches, notes, danglingCname };
};

export class ScannerEngine {
  private sdk: BackendSDK;
  private repo: StoreRepository;
  private fingerprints: ServiceFingerprint[];
  private scan: ActiveScan | undefined;
  private busy = false;
  private lastProgress: ScanProgress = idleProgress();

  constructor(
    sdk: BackendSDK,
    repo: StoreRepository,
    fingerprints: ServiceFingerprint[],
  ) {
    this.sdk = sdk;
    this.repo = repo;
    this.fingerprints = fingerprints;
  }

  isRunning(): boolean {
    return this.scan?.progress.state === "running";
  }

  getProgress(): ScanProgress {
    if (this.scan !== undefined) {
      return { ...this.scan.progress };
    }
    return { ...this.lastProgress };
  }

  start(hosts: string[], skipped: number): Result<ScanProgress> {
    if (this.busy || this.isRunning()) {
      return err("A scan is already running");
    }
    if (hosts.length === 0) {
      return err("No hosts to scan");
    }
    const progress: ScanProgress = {
      state: "running",
      total: hosts.length,
      done: 0,
      vulnerable: 0,
      review: 0,
      errors: 0,
      skipped,
      startedAt: Date.now(),
    };
    const scan: ActiveScan = {
      progress,
      hosts: [...hosts],
      cursor: 0,
      cancelled: false,
      lastEmit: 0,
      wildcardCache: new Map(),
    };
    this.scan = scan;
    this.busy = true;
    this.emit(scan, true);
    void Promise.resolve().then(() => this.run(scan));
    return ok({ ...progress });
  }

  cancel(): Result<void> {
    const scan = this.scan;
    if (scan === undefined || scan.progress.state !== "running") {
      return err("No active scan");
    }
    scan.cancelled = true;
    scan.progress.state = "cancelled";
    this.emit(scan, true);
    return ok(undefined);
  }

  private async run(scan: ActiveScan): Promise<void> {
    try {
      const config = await loadConfig(this.repo);
      const workerCount = Math.min(
        Math.max(1, config.concurrency),
        scan.hosts.length,
      );
      const worker = async (): Promise<void> => {
        for (;;) {
          if (scan.cancelled) {
            return;
          }
          const index = scan.cursor;
          scan.cursor += 1;
          const host = scan.hosts[index];
          if (host === undefined) {
            return;
          }
          scan.progress.currentHost = host;
          try {
            await this.scanOne(scan, host, config);
          } catch (error) {
            scan.progress.errors += 1;
            this.sdk.console.warn(
              `Takeover Radar: failed to scan ${host}: ${describeError(error)}`,
            );
          }
          scan.progress.done += 1;
          this.emit(scan);
        }
      };
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
      scan.progress.state = scan.cancelled ? "cancelled" : "completed";
    } catch (error) {
      scan.progress.state = "failed";
      scan.progress.error = describeError(error);
      this.sdk.console.error(
        `Takeover Radar: scan failed: ${scan.progress.error}`,
      );
    } finally {
      scan.progress.currentHost = undefined;
      scan.progress.finishedAt = Date.now();
      this.emit(scan, true);
      this.lastProgress = { ...scan.progress };
      this.busy = false;
    }
  }

  private async scanOne(
    scan: ActiveScan,
    host: string,
    config: ScannerConfig,
  ): Promise<void> {
    const existing = await this.repo.getHost(host);
    if (existing === undefined) {
      return;
    }

    const dns = config.dnsEnabled
      ? await resolveHostDns(this.sdk, host, config, scan.wildcardCache)
      : emptyDns();
    const dnsAvailable = config.dnsEnabled && dns.error === undefined;
    // NXDOMAIN, NODATA and CNAME targets with no address all have no address
    // to connect to; probing them only produces noisy connection errors.
    const unresolved = dnsAvailable && dns.addresses.length === 0;
    const probes = unresolved ? [] : await probeHost(this.sdk, host, config);

    const evaluation = evaluateHost(
      host,
      dns,
      probes,
      this.fingerprints,
      config,
    );

    const allProbesFailed =
      probes.length > 0 &&
      probes.every((entry) => entry.probe.status === undefined);
    const dnsIncomplete = config.dnsEnabled && dns.error !== undefined;
    let status: HostStatus = "clean";
    if (evaluation.matches.length > 0) {
      // Only a high-confidence match is shown as confirmed; everything else
      // stays in Review for a human to check.
      status =
        evaluation.matches[0]?.confidence === "high" ? "vulnerable" : "review";
    } else if (evaluation.danglingCname) {
      status = "review";
    } else if (dnsIncomplete || allProbesFailed) {
      status = "error";
    }

    const findingState = await resolveFindingState(
      this.sdk,
      existing,
      host,
      evaluation.matches[0],
    );
    const updated: HostRecord = {
      ...existing,
      status,
      lastScannedAt: Date.now(),
      dns,
      http: probes.map((entry) => entry.probe),
      matches: evaluation.matches,
      notes: evaluation.notes,
      findingCreated: findingState.findingCreated,
      findingRequestId: findingState.findingRequestId,
    };
    // The host may have been removed or cleared while DNS/HTTP work was in
    // flight; never resurrect it from a stale scan snapshot.
    const stored = await this.repo.updateHost(updated);
    if (!stored) {
      return;
    }

    if (status === "vulnerable") {
      scan.progress.vulnerable += 1;
    } else if (status === "review") {
      scan.progress.review += 1;
    } else if (status === "error") {
      scan.progress.errors += 1;
    }

    this.sdk.api.send("scan:result", updated);
  }

  private emit(scan: ActiveScan, force = false): void {
    const now = Date.now();
    if (!force && now - scan.lastEmit < PROGRESS_INTERVAL_MS) {
      return;
    }
    scan.lastEmit = now;
    this.sdk.api.send("scan:progress", { ...scan.progress });
  }
}
