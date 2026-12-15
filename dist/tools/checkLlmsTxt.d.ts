import { type DnsLookupFn, type FetchLike } from "../security/ssrf.js";
import type { LlmsTxtAuditResult } from "../types.js";
export interface CheckLlmsTxtDeps {
    dnsLookup?: DnsLookupFn;
    fetchImpl?: FetchLike;
    maxLinkSamples?: number;
    linkConcurrency?: number;
}
export declare function runCheckLlmsTxt(inputDomain: string, deps?: CheckLlmsTxtDeps): Promise<LlmsTxtAuditResult>;
export declare function formatLlmsTxtReport(result: LlmsTxtAuditResult): string;
