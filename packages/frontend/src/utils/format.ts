import type { Confidence, HostStatus, MatchKind, ServiceStatus } from "shared";

export type TagSeverity =
  "success" | "info" | "warn" | "danger" | "secondary" | "contrast";

export const statusLabel = (status: HostStatus): string => {
  switch (status) {
    case "unscanned":
      return "Unscanned";
    case "clean":
      return "Clean";
    case "review":
      return "Review";
    case "vulnerable":
      return "Confirmed";
    case "error":
      return "Error";
  }
};

export const statusSeverity = (status: HostStatus): TagSeverity => {
  switch (status) {
    case "vulnerable":
      return "danger";
    case "review":
      return "warn";
    case "error":
      return "danger";
    case "clean":
      return "success";
    default:
      return "secondary";
  }
};

export const confidenceSeverity = (confidence: Confidence): TagSeverity => {
  switch (confidence) {
    case "high":
      return "danger";
    case "medium":
      return "warn";
    default:
      return "secondary";
  }
};

export const confidenceLabel = (confidence: Confidence): string => {
  switch (confidence) {
    case "high":
      return "High confidence";
    case "medium":
      return "Medium confidence";
    default:
      return "Low confidence";
  }
};

export const confidenceTag = (confidence: Confidence): string => {
  switch (confidence) {
    case "high":
      return "High";
    case "medium":
      return "Medium";
    default:
      return "Low";
  }
};

export const serviceStatusLabel = (status: ServiceStatus): string =>
  status === "vulnerable" ? "Vulnerable service" : "Edge case";

export const matchKindLabel = (kind: MatchKind): string => {
  switch (kind) {
    case "nxdomain-cname":
      return "Dangling CNAME (target does not resolve)";
    case "dangling-cname":
      return "Dangling CNAME";
    case "http-fingerprint":
      return "HTTP fingerprint";
  }
};

export const formatDateTime = (timestamp: number): string =>
  new Date(timestamp).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export const formatAge = (timestamp: number | undefined): string => {
  if (timestamp === undefined) {
    return "Never";
  }
  const diff = Date.now() - timestamp;
  if (diff < 60000) {
    return "Just now";
  }
  if (diff < 3600000) {
    return `${Math.floor(diff / 60000)}m ago`;
  }
  if (diff < 86400000) {
    return `${Math.floor(diff / 3600000)}h ago`;
  }
  if (diff < 7 * 86400000) {
    return `${Math.floor(diff / 86400000)}d ago`;
  }
  return formatDateTime(timestamp);
};

export const statusWeight = (status: HostStatus): number => {
  switch (status) {
    case "vulnerable":
      return 0;
    case "review":
      return 1;
    case "error":
      return 2;
    case "unscanned":
      return 3;
    default:
      return 4;
  }
};
