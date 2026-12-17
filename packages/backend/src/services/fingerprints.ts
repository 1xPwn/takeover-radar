import { readFile } from "fs/promises";
import path from "path";

import type { Confidence, ServiceFingerprint, ServiceStatus } from "shared";

import type { BackendSDK } from "../types";

import type { ProbeResult } from "./probe";

type FingerprintMatch = {
  probe: ProbeResult;
  fingerprint: string;
  snippet: string;
  statusFallback: boolean;
};

const escapeRegExp = (value: string): string =>
  value.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

const isServiceStatus = (value: unknown): value is ServiceStatus =>
  value === "vulnerable" || value === "edge";

const parseService = (value: unknown): ServiceFingerprint | undefined => {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const raw = value as Record<string, unknown>;
  if (
    typeof raw.id !== "string" ||
    typeof raw.service !== "string" ||
    !isServiceStatus(raw.status) ||
    !Array.isArray(raw.cnameSuffixes) ||
    !Array.isArray(raw.fingerprints) ||
    typeof raw.remediation !== "string"
  ) {
    return undefined;
  }

  const cnameSuffixes = raw.cnameSuffixes.filter(
    (entry): entry is string => typeof entry === "string",
  );
  const fingerprints = raw.fingerprints.filter(
    (entry): entry is string => typeof entry === "string",
  );

  return {
    id: raw.id,
    service: raw.service,
    status: raw.status,
    cnameSuffixes,
    fingerprints,
    httpStatus: typeof raw.httpStatus === "number" ? raw.httpStatus : undefined,
    nxdomain: raw.nxdomain === true,
    weakFingerprint: raw.weakFingerprint === true,
    requiresCname: raw.requiresCname === true ? true : undefined,
    statusFallback: raw.statusFallback === true ? true : undefined,
    docs: typeof raw.docs === "string" ? raw.docs : undefined,
    remediation: raw.remediation,
  };
};

export const loadServiceFingerprints = async (
  sdk: BackendSDK,
): Promise<ServiceFingerprint[]> => {
  const filePath = path.join(sdk.meta.assetsPath(), "services.json");
  const raw = await readFile(filePath, { encoding: "utf8" });
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("services.json must contain an array");
  }
  const services: ServiceFingerprint[] = [];
  for (const entry of parsed) {
    const service = parseService(entry);
    if (service !== undefined) {
      services.push(service);
    }
  }
  return services;
};

const patternMatches = (pattern: string, target: string): boolean => {
  const normalizedPattern = pattern.trim().toLowerCase();
  const normalizedTarget = target.trim().toLowerCase().replace(/\.+$/, "");
  if (normalizedPattern === "") {
    return false;
  }
  if (normalizedPattern.includes("*")) {
    const escaped = escapeRegExp(normalizedPattern).replace(/\*/g, ".*");
    const regex = new RegExp(`^(?:[a-z0-9_-]+\\.)*${escaped}$`, "i");
    return regex.test(normalizedTarget);
  }
  return (
    normalizedTarget === normalizedPattern ||
    normalizedTarget.endsWith(`.${normalizedPattern}`)
  );
};

export const findCnameTarget = (
  service: ServiceFingerprint,
  cnameChain: string[],
): string | undefined => {
  for (const target of cnameChain) {
    for (const pattern of service.cnameSuffixes) {
      if (patternMatches(pattern, target)) {
        return target;
      }
    }
  }
  return undefined;
};

const excerptAround = (text: string, index: number, length: number): string => {
  const start = Math.max(0, index - 80);
  const end = Math.min(text.length, index + length + 140);
  const body = text.slice(start, end).replace(/\s+/g, " ").trim();
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  return `${prefix}${body}${suffix}`.slice(0, 320);
};

const searchMarker = (
  text: string,
  marker: string,
): { index: number; length: number } | undefined => {
  const trimmed = marker.trim();
  if (trimmed === "") {
    return undefined;
  }
  if (trimmed.includes("*")) {
    const regex = new RegExp(escapeRegExp(trimmed).replace(/\*/g, ".*"), "i");
    const match = regex.exec(text);
    if (match === null) {
      return undefined;
    }
    return { index: match.index, length: match[0].length };
  }
  const index = text.toLowerCase().indexOf(trimmed.toLowerCase());
  if (index < 0) {
    return undefined;
  }
  return { index, length: trimmed.length };
};

export const findFingerprintMatch = (
  service: ServiceFingerprint,
  probes: ProbeResult[],
  cnameTarget?: string,
): FingerprintMatch | undefined => {
  // Generic or collision-prone markers are only meaningful when the DNS
  // already points at this service. Without that context they are guesswork.
  const needsCname = service.weakFingerprint || service.requiresCname === true;
  if (needsCname && cnameTarget === undefined) {
    return undefined;
  }
  for (const probe of probes) {
    if (probe.probe.status === undefined) {
      continue;
    }
    const text = `${probe.title}\n${probe.text}`;
    for (const marker of service.fingerprints) {
      const found = searchMarker(text, marker);
      if (found !== undefined) {
        return {
          probe,
          fingerprint: marker,
          snippet: excerptAround(text, found.index, found.length),
          statusFallback: false,
        };
      }
    }
  }

  // Status-only evidence is weaker and only used when the DNS chain already
  // points at the service and no textual marker matched any probe.
  if (cnameTarget === undefined || service.httpStatus === undefined) {
    return undefined;
  }
  if (service.fingerprints.length > 0 && service.statusFallback !== true) {
    return undefined;
  }
  for (const probe of probes) {
    if (probe.probe.status === service.httpStatus) {
      return {
        probe,
        fingerprint: `HTTP ${service.httpStatus}`,
        snippet: probe.probe.title ?? "",
        statusFallback: true,
      };
    }
  }
  return undefined;
};

export const downgradeConfidence = (confidence: Confidence): Confidence => {
  if (confidence === "high") {
    return "medium";
  }
  if (confidence === "medium") {
    return "low";
  }
  return "low";
};

export const confidenceWeight = (confidence: Confidence): number => {
  if (confidence === "high") {
    return 3;
  }
  if (confidence === "medium") {
    return 2;
  }
  return 1;
};
