import { type DnsLookupFn, type FetchLike } from "../security/ssrf.js";
import type { NgramAuditResult } from "../types.js";
export interface AuditNgramDeps {
    dnsLookup?: DnsLookupFn;
    fetchImpl?: FetchLike;
}
export declare function runAuditNgramDensity(inputUrl: string, targetKeyword: string, deps?: AuditNgramDeps): Promise<NgramAuditResult>;
export declare function formatNgramAuditReport(result: NgramAuditResult): string;
