import type { HostRecord } from "shared";

const escapeCsv = (value: string): string => {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
};

const csvCell = (value: string): string => {
  const first = value.charAt(0);
  const guarded =
    first === "=" ||
    first === "+" ||
    first === "-" ||
    first === "@" ||
    first === "\t" ||
    first === "\r"
      ? `'${value}`
      : value;
  return escapeCsv(guarded);
};

const downloadText = (filename: string, content: string, mime: string) => {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

const csvRows = (records: HostRecord[]): string[][] => {
  const header = [
    "host",
    "status",
    "source",
    "top_service",
    "confidence",
    "kind",
    "cname_chain",
    "addresses",
    "http_status",
    "http_title",
    "last_scanned_at",
    "finding_created",
  ];
  const rows = records.map((record) => {
    const top = record.matches[0];
    const http = record.http.find((entry) => entry.status !== undefined);
    return [
      record.host,
      record.status,
      record.source,
      top?.service ?? "",
      top?.confidence ?? "",
      top?.kind ?? "",
      (record.dns?.cnameChain ?? []).join(" -> "),
      (record.dns?.addresses ?? []).join(" "),
      http?.status?.toString() ?? "",
      http?.title ?? "",
      record.lastScannedAt !== undefined
        ? new Date(record.lastScannedAt).toISOString()
        : "",
      record.findingCreated ? "yes" : "no",
    ];
  });
  return [header, ...rows];
};

export const exportHosts = (
  format: "csv" | "json",
  records: HostRecord[],
): void => {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  if (format === "json") {
    downloadText(
      `takeover-radar-${stamp}.json`,
      JSON.stringify(records, null, 2),
      "application/json",
    );
    return;
  }
  const content = csvRows(records)
    .map((row) => row.map(csvCell).join(","))
    .join("\n");
  downloadText(
    `takeover-radar-${stamp}.csv`,
    `${content}\n`,
    "text/csv;charset=utf-8",
  );
};
