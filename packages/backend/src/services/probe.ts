import { type Request, RequestSpec } from "caido:utils";
import type { HttpProbe, ScannerConfig } from "shared";

import type { BackendSDK } from "../types";

const MAX_BODY_CHARS = 250000;
const MAX_TITLE_CHARS = 200;
const USER_AGENT = "TakeoverRadar/1.0";

export type ProbeResult = {
  probe: HttpProbe;
  text: string;
  title: string;
  request?: Request;
};

const extractTitle = (text: string): string => {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text);
  if (match === null) {
    return "";
  }
  const raw = (match[1] ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return raw.slice(0, MAX_TITLE_CHARS);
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
      reject(new Error(`Request timed out after ${timeoutMs} ms`));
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

const probeUrl = async (
  sdk: BackendSDK,
  url: string,
  scheme: "http" | "https",
  config: ScannerConfig,
  save = false,
): Promise<ProbeResult> => {
  const spec = new RequestSpec(url);
  spec.setMethod("GET");
  spec.setHeader("user-agent", USER_AGENT);
  spec.setHeader(
    "accept",
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  );

  try {
    const payload = await sendWithDeadline(sdk, spec, config.timeoutMs, save);
    const response = payload.response;
    const status = response.getCode();
    const contentType = response.getHeader("content-type")?.[0];
    const server = response.getHeader("server")?.[0];
    const body = response.getBody();
    let text = "";
    if (body !== undefined && body.length > 0) {
      text = body.toText().slice(0, MAX_BODY_CHARS);
    }
    const title = extractTitle(text);
    return {
      probe: {
        url,
        scheme,
        status,
        title: title === "" ? undefined : title,
        server: server?.slice(0, 120),
        contentType: contentType?.slice(0, 120),
        snippet: "",
      },
      text,
      title,
      request: save ? payload.request : undefined,
    };
  } catch (error) {
    return {
      probe: {
        url,
        scheme,
        error: error instanceof Error ? error.message : String(error),
      },
      text: "",
      title: "",
    };
  }
};

export const probeHost = async (
  sdk: BackendSDK,
  host: string,
  config: ScannerConfig,
): Promise<ProbeResult[]> => {
  const httpsUrl = `https://${host}/`;
  const httpsResult = await probeUrl(sdk, httpsUrl, "https", config);
  if (httpsResult.probe.status !== undefined) {
    return [httpsResult];
  }
  const httpUrl = `http://${host}/`;
  const httpResult = await probeUrl(sdk, httpUrl, "http", config);
  return [httpsResult, httpResult];
};

export const probeForFinding = async (
  sdk: BackendSDK,
  host: string,
  config: ScannerConfig,
): Promise<Request | undefined> => {
  const httpsUrl = `https://${host}/`;
  const httpsResult = await probeUrl(sdk, httpsUrl, "https", config, true);
  if (
    httpsResult.probe.status !== undefined &&
    httpsResult.request !== undefined
  ) {
    return httpsResult.request;
  }
  const httpUrl = `http://${host}/`;
  const httpResult = await probeUrl(sdk, httpUrl, "http", config, true);
  if (
    httpResult.probe.status !== undefined &&
    httpResult.request !== undefined
  ) {
    return httpResult.request;
  }
  return undefined;
};
