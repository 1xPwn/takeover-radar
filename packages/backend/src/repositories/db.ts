import type { HostDns, HostRecord, HostStatus } from "shared";
import type { Database } from "sqlite";

type Db = Database;

const HOST_STATUSES: HostStatus[] = [
  "unscanned",
  "clean",
  "review",
  "vulnerable",
  "error",
];

type HostRow = {
  data: string;
};

type SettingRow = {
  value: string;
};

export class StoreRepository {
  private db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async init(): Promise<void> {
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS hosts (
        host TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        added_at INTEGER NOT NULL,
        status TEXT NOT NULL,
        last_scanned_at INTEGER,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  async listHosts(): Promise<HostRecord[]> {
    const statement = await this.db.prepare(
      "SELECT data FROM hosts ORDER BY added_at ASC, host ASC",
    );
    const rows = await statement.all<HostRow>();
    const hosts: HostRecord[] = [];
    for (const row of rows) {
      const record = parseHostRecord(row.data);
      if (record !== undefined) {
        hosts.push(record);
      }
    }
    return hosts;
  }

  async getHost(host: string): Promise<HostRecord | undefined> {
    const statement = await this.db.prepare(
      "SELECT data FROM hosts WHERE host = ?",
    );
    const row = await statement.get<HostRow>(host);
    if (row === undefined) {
      return undefined;
    }
    return parseHostRecord(row.data);
  }

  async upsertHost(record: HostRecord): Promise<void> {
    const statement = await this.db.prepare(
      `INSERT INTO hosts (host, source, added_at, status, last_scanned_at, data)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(host) DO UPDATE SET
         status = excluded.status,
         last_scanned_at = excluded.last_scanned_at,
         data = excluded.data`,
    );
    await statement.run(
      record.host,
      record.source,
      record.addedAt,
      record.status,
      record.lastScannedAt ?? null,
      JSON.stringify(record),
    );
  }

  async updateHost(record: HostRecord): Promise<boolean> {
    const statement = await this.db.prepare(
      `UPDATE hosts
       SET status = ?, last_scanned_at = ?, data = ?
       WHERE host = ?`,
    );
    const result = await statement.run(
      record.status,
      record.lastScannedAt ?? null,
      JSON.stringify(record),
      record.host,
    );
    return result.changes > 0;
  }

  async deleteHost(host: string): Promise<boolean> {
    const statement = await this.db.prepare(
      "SELECT host FROM hosts WHERE host = ?",
    );
    const existing = await statement.get<{ host: string }>(host);
    if (existing === undefined) {
      return false;
    }
    const remove = await this.db.prepare("DELETE FROM hosts WHERE host = ?");
    await remove.run(host);
    return true;
  }

  async clearHosts(): Promise<void> {
    await this.db.exec("DELETE FROM hosts");
  }

  async getSetting(key: string): Promise<string | undefined> {
    const statement = await this.db.prepare(
      "SELECT value FROM settings WHERE key = ?",
    );
    const row = await statement.get<SettingRow>(key);
    return row?.value;
  }

  async setSetting(key: string, value: string): Promise<void> {
    const statement = await this.db.prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    );
    await statement.run(key, value);
  }
}

const readStringList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];

const parseHostStatus = (value: unknown): HostStatus =>
  HOST_STATUSES.includes(value as HostStatus)
    ? (value as HostStatus)
    : "unscanned";

const parseHostDns = (value: unknown): HostDns | undefined => {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const raw = value as Record<string, unknown>;
  return {
    cnameChain: readStringList(raw.cnameChain),
    addresses: readStringList(raw.addresses),
    nxdomain: raw.nxdomain === true,
    targetNxdomain: raw.targetNxdomain === true,
    wildcard: raw.wildcard === true,
    error: typeof raw.error === "string" ? raw.error : undefined,
  };
};

const parseHostRecord = (data: string): HostRecord | undefined => {
  try {
    const parsed = JSON.parse(data) as HostRecord;
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      typeof parsed.host !== "string"
    ) {
      return undefined;
    }
    return {
      host: parsed.host,
      source: parsed.source === "history" ? "history" : "manual",
      addedAt: typeof parsed.addedAt === "number" ? parsed.addedAt : Date.now(),
      status: parseHostStatus(parsed.status),
      lastScannedAt:
        typeof parsed.lastScannedAt === "number"
          ? parsed.lastScannedAt
          : undefined,
      dns: parseHostDns(parsed.dns),
      http: Array.isArray(parsed.http) ? parsed.http : [],
      matches: Array.isArray(parsed.matches) ? parsed.matches : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      findingRequestId:
        typeof parsed.findingRequestId === "string"
          ? parsed.findingRequestId
          : undefined,
      findingCreated: parsed.findingCreated === true,
    };
  } catch {
    return undefined;
  }
};
