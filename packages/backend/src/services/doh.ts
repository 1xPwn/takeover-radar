import { type Request, RequestSpec } from "caido:utils";
import type { HostDns, ScannerConfig } from "shared";

import type { BackendSDK } from "../types";
import { normalizeCnameTarget, registrableZone } from "../utils/hosts";

type DohAnswer = {
  name: string;
  type: number;
  data: string;
};

type DohResult = {
  status: number;
  answers: DohAnswer[];
};

const TYPE_A = 1;
const TYPE_CNAME = 5;
const TYPE_AAAA = 28;

const MAX_CNAME_DEPTH = 5;

const buildDohUrl = (
  config: ScannerConfig,
  name: string,
  type: string,
): string => {
  const encodedName = encodeURIComponent(name);
  const encodedType = encodeURIComponent(type);
  if (config.dohProvider === "google") {
    return `https://dns.google/resolve?name=${encodedName}&type=${encodedType}`;
  }
  if (config.dohProvider === "custom") {
    return config.customDohUrl
      .replace(/\{name\}/g, encodedName)
      .replace(/\{type\}/g, encodedType);
  }
  return `https://cloudflare-dns.com/dns-query?name=${encodedName}&type=${encodedType}`;
};

const sendWithDeadline = async (
  sdk: BackendSDK,
  spec: RequestSpec,
  timeoutMs: number,
  save = false,
) => {
  const pending = sdk.requests.send(spec, {
    timeouts: {
      connect: timeoutMs,
      partial: timeoutMs,
      global: timeoutMs,
    },
    save,
    plugins: false,
  });
  let timer: Timeout | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`DNS lookup timed out after ${timeoutMs} ms`));
    }, timeoutMs + 1500);
  });
  try {
    return await Promise.race([pending, deadline]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
};

const toDohAnswer = (value: unknown): DohAnswer | undefined => {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const raw = value as Record<string, unknown>;
  if (
    typeof raw.name !== "string" ||
    typeof raw.type !== "number" ||
    typeof raw.data !== "string"
  ) {
    return undefined;
  }
  return { name: raw.name, type: raw.type, data: raw.data };
};

const sendDohRequest = (
  sdk: BackendSDK,
  config: ScannerConfig,
  name: string,
  type: string,
  save = false,
) => {
  const spec = new RequestSpec(buildDohUrl(config, name, type));
  spec.setMethod("GET");
  spec.setHeader("accept", "application/dns-json");
  spec.setHeader("user-agent", "TakeoverRadar/1.0");
  return sendWithDeadline(sdk, spec, config.timeoutMs, save);
};

export const saveDohEvidence = async (
  sdk: BackendSDK,
  config: ScannerConfig,
  host: string,
): Promise<Request | undefined> => {
  try {
    const payload = await sendDohRequest(sdk, config, host, "CNAME", true);
    const code = payload.response.getCode();
    if (code >= 200 && code < 300) {
      return payload.request;
    }
  } catch {
    return undefined;
  }
  return undefined;
};

const queryDoh = async (
  sdk: BackendSDK,
  config: ScannerConfig,
  name: string,
  type: string,
): Promise<DohResult> => {
  const payload = await sendDohRequest(sdk, config, name, type);
  const code = payload.response.getCode();
  if (code < 200 || code >= 300) {
    throw new Error(`DoH endpoint returned HTTP ${code}`);
  }
  const body = payload.response.getBody();
  if (body === undefined || body.length === 0) {
    throw new Error("DoH endpoint returned an empty response");
  }
  const parsed: unknown = JSON.parse(body.toText());
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("DoH endpoint returned an invalid response");
  }
  const raw = parsed as Record<string, unknown>;
  if (typeof raw.Status !== "number") {
    throw new Error("DoH response is missing Status");
  }
  const answers: DohAnswer[] = [];
  if (Array.isArray(raw.Answer)) {
    for (const entry of raw.Answer) {
      const answer = toDohAnswer(entry);
      if (answer !== undefined) {
        answers.push(answer);
      }
    }
  }
  return { status: raw.Status, answers };
};

const normalizeRecordName = (name: string): string =>
  name.trim().toLowerCase().replace(/\.+$/, "");

const findCnameAnswer = (
  result: DohResult,
  current: string,
): string | undefined => {
  for (const answer of result.answers) {
    if (
      answer.type === TYPE_CNAME &&
      normalizeRecordName(answer.name) === current
    ) {
      const target = normalizeCnameTarget(answer.data);
      if (target !== "") {
        return target;
      }
    }
  }
  return undefined;
};

const resolveCnameChain = async (
  sdk: BackendSDK,
  config: ScannerConfig,
  host: string,
): Promise<string[]> => {
  const chain: string[] = [];
  let current = host;
  for (let depth = 0; depth < MAX_CNAME_DEPTH; depth += 1) {
    const result = await queryDoh(sdk, config, current, "CNAME");
    if (result.status !== 0 && result.status !== 3) {
      throw new Error(`DoH lookup failed with status ${result.status}`);
    }
    const next = findCnameAnswer(result, current);
    if (next === undefined || chain.includes(next)) {
      break;
    }
    chain.push(next);
    current = next;
  }
  return chain;
};

const collectAddresses = (result: DohResult, type: number): string[] =>
  result.answers
    .filter((answer) => answer.type === type)
    .map((answer) => answer.data);

export type WildcardCache = Map<string, boolean | Promise<boolean>>;

const checkWildcard = async (
  sdk: BackendSDK,
  config: ScannerConfig,
  host: string,
  cache: WildcardCache,
): Promise<boolean> => {
  const zone = registrableZone(host);
  const cached = cache.get(zone);
  if (cached !== undefined) {
    return cached;
  }
  const label = `tr-${Math.random().toString(36).slice(2, 10)}`;
  const probeHost = `${label}.${zone}`;
  const pending = (async (): Promise<boolean> => {
    try {
      const result = await queryDoh(sdk, config, probeHost, "A");
      return (
        result.status === 0 &&
        result.answers.some(
          (answer) =>
            answer.type === TYPE_A ||
            answer.type === TYPE_AAAA ||
            answer.type === TYPE_CNAME,
        )
      );
    } catch {
      return false;
    }
  })();
  cache.set(zone, pending);
  return pending;
};

export const emptyDns = (): HostDns => ({
  cnameChain: [],
  addresses: [],
  nxdomain: false,
  targetNxdomain: false,
  wildcard: false,
});

export const resolveHostDns = async (
  sdk: BackendSDK,
  host: string,
  config: ScannerConfig,
  wildcardCache: WildcardCache,
): Promise<HostDns> => {
  if (!config.dnsEnabled) {
    return emptyDns();
  }

  try {
    const cnameChain = await resolveCnameChain(sdk, config, host);
    const finalTarget =
      cnameChain.length > 0
        ? (cnameChain[cnameChain.length - 1] as string)
        : host;

    const [aResult, aaaaResult] = await Promise.all([
      queryDoh(sdk, config, finalTarget, "A"),
      queryDoh(sdk, config, finalTarget, "AAAA"),
    ]);

    for (const result of [aResult, aaaaResult]) {
      if (result.status !== 0 && result.status !== 3) {
        throw new Error(`DoH lookup failed with status ${result.status}`);
      }
    }

    const addresses = [
      ...collectAddresses(aResult, TYPE_A),
      ...collectAddresses(aaaaResult, TYPE_AAAA),
    ];
    const hasCname = cnameChain.length > 0;
    const targetNxdomain = hasCname && addresses.length === 0;
    const nxdomain =
      !hasCname &&
      addresses.length === 0 &&
      (aResult.status === 3 || aaaaResult.status === 3);

    let wildcard = false;
    if (config.wildcardCheck) {
      wildcard = await checkWildcard(sdk, config, host, wildcardCache);
    }

    return {
      cnameChain,
      addresses,
      nxdomain,
      targetNxdomain,
      wildcard,
    };
  } catch (error) {
    return {
      ...emptyDns(),
      error: error instanceof Error ? error.message : String(error),
    };
  }
};
