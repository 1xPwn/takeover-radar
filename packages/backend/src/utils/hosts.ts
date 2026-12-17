const HOSTNAME_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;

const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;

const MULTI_PART_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "me.uk",
  "net.uk",
  "com.au",
  "net.au",
  "org.au",
  "edu.au",
  "gov.au",
  "co.jp",
  "ne.jp",
  "or.jp",
  "ac.jp",
  "go.jp",
  "com.br",
  "net.br",
  "org.br",
  "com.cn",
  "net.cn",
  "org.cn",
  "gov.cn",
  "co.in",
  "net.in",
  "org.in",
  "co.nz",
  "net.nz",
  "org.nz",
  "co.za",
  "org.za",
  "com.mx",
  "com.tr",
  "com.sg",
  "com.hk",
  "com.tw",
  "co.kr",
  "or.kr",
  "co.il",
  "com.ar",
  "com.co",
  "com.pe",
  "com.ua",
  "co.id",
  "com.my",
  "com.ph",
  "com.vn",
  "co.th",
  "com.pk",
  "com.eg",
  "com.sa",
  "com.ng",
  "co.ke",
]);

const isIpAddress = (value: string): boolean => {
  if (IPV4_PATTERN.test(value)) {
    return true;
  }
  return value.includes(":");
};

export const normalizeHost = (input: string): string | undefined => {
  let value = input.trim().toLowerCase();
  if (value === "") {
    return undefined;
  }

  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  for (const separator of ["/", "?", "#"]) {
    const index = value.indexOf(separator);
    if (index >= 0) {
      value = value.slice(0, index);
    }
  }

  if (value.includes("@")) {
    const at = value.lastIndexOf("@");
    value = value.slice(at + 1);
  }

  if (value.startsWith("[")) {
    return undefined;
  }

  const firstColon = value.indexOf(":");
  if (firstColon >= 0) {
    if (value.indexOf(":", firstColon + 1) >= 0) {
      return undefined;
    }
    value = value.slice(0, firstColon);
  }

  value = value.replace(/\.+$/, "");
  if (value.startsWith("*.")) {
    value = value.slice(2);
  }
  if (value === "") {
    return undefined;
  }

  let hostname: string;
  try {
    hostname = new URL(`http://${value}`).hostname.toLowerCase();
  } catch {
    return undefined;
  }

  hostname = hostname.replace(/\.+$/, "").replace(/^\.+/, "");
  if (hostname === "" || isIpAddress(hostname)) {
    return undefined;
  }
  if (!HOSTNAME_PATTERN.test(hostname)) {
    return undefined;
  }
  return hostname;
};

type ParsedHosts = {
  valid: string[];
  invalid: string[];
  duplicates: number;
};

export const parseHostsInput = (input: string): ParsedHosts => {
  const tokens = input
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter((token) => token !== "");
  const valid: string[] = [];
  const seen = new Set<string>();
  const invalid: string[] = [];
  const invalidSeen = new Set<string>();
  let duplicates = 0;

  for (const token of tokens) {
    const normalized = normalizeHost(token);
    if (normalized === undefined) {
      if (!invalidSeen.has(token) && invalid.length < 100) {
        invalidSeen.add(token);
        invalid.push(token);
      }
      continue;
    }
    if (seen.has(normalized)) {
      duplicates += 1;
      continue;
    }
    seen.add(normalized);
    valid.push(normalized);
  }

  return { valid, invalid, duplicates };
};

export const registrableZone = (host: string): string => {
  const labels = host.split(".").filter((label) => label !== "");
  if (labels.length <= 2) {
    return host;
  }
  const lastTwo = labels.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.has(lastTwo)) {
    return labels.slice(-3).join(".");
  }
  return lastTwo;
};

export const normalizeCnameTarget = (target: string): string =>
  target.trim().toLowerCase().replace(/\.+$/, "");
