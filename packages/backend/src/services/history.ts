import type { Scope } from "caido:utils";

import type { BackendSDK } from "../types";
import { normalizeHost } from "../utils/hosts";

const HISTORY_PAGE_SIZE = 1000;
const MAX_HISTORY_REQUESTS = 100000;

const normalizeScopePattern = (raw: string): string | undefined => {
  let value = raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  const cut = value.search(/[/?#]/);
  if (cut >= 0) {
    value = value.slice(0, cut);
  }
  const at = value.lastIndexOf("@");
  if (at >= 0) {
    value = value.slice(at + 1);
  }
  const colon = value.indexOf(":");
  if (colon >= 0) {
    value = value.slice(0, colon);
  }
  value = value.replace(/\.+$/, "");
  if (value.startsWith("*.")) {
    const rest = value.slice(2).replace(/^\.+/, "");
    return rest === "" ? undefined : `*.${rest}`;
  }
  return value === "" ? undefined : value;
};

const patternMatchesHost = (pattern: string, host: string): boolean => {
  if (pattern.startsWith("*.")) {
    return host.endsWith(`.${pattern.slice(2)}`);
  }
  return host === pattern || host.endsWith(`.${pattern}`);
};

export const isHostInScope = (host: string, scopes: Scope[]): boolean => {
  for (const scope of scopes) {
    const allowlist = scope.allowlist
      .map(normalizeScopePattern)
      .filter((entry): entry is string => entry !== undefined);
    if (!allowlist.some((pattern) => patternMatchesHost(pattern, host))) {
      continue;
    }
    const denylist = scope.denylist
      .map(normalizeScopePattern)
      .filter((entry): entry is string => entry !== undefined);
    if (denylist.some((pattern) => patternMatchesHost(pattern, host))) {
      continue;
    }
    return true;
  }
  return false;
};

type HistoryHosts = {
  found: number;
  hosts: string[];
  outOfScope: number;
  noScope: boolean;
};

export const collectHistoryHosts = async (
  sdk: BackendSDK,
  scopeOnly: boolean,
  scopes: Scope[],
): Promise<HistoryHosts> => {
  const restrict = scopeOnly && scopes.length > 0;
  const noScope = scopeOnly && scopes.length === 0;
  const included = new Set<string>();
  const excluded = new Set<string>();
  const seen = new Set<string>();

  const buildQuery = () =>
    sdk.requests
      .query()
      .first(HISTORY_PAGE_SIZE)
      .ascending("req", "created_at");

  let page = await buildQuery().execute();
  let visited = 0;
  while (visited < MAX_HISTORY_REQUESTS) {
    for (const item of page.items) {
      if (visited >= MAX_HISTORY_REQUESTS) {
        break;
      }
      visited += 1;
      const host = normalizeHost(item.request.getHost());
      if (host === undefined || seen.has(host)) {
        continue;
      }
      seen.add(host);
      if (restrict && !isHostInScope(host, scopes)) {
        excluded.add(host);
        continue;
      }
      included.add(host);
    }
    if (!page.pageInfo.hasNextPage || visited >= MAX_HISTORY_REQUESTS) {
      break;
    }
    page = await buildQuery().after(page.pageInfo.endCursor).execute();
  }

  return {
    found: included.size + excluded.size,
    hosts: [...included].sort(),
    outOfScope: excluded.size,
    noScope,
  };
};
