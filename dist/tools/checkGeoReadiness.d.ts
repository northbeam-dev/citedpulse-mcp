import { type DnsLookupFn, type FetchLike } from "../security/ssrf.js";
import type { GeoReadinessResult } from "../types.js";
export interface GeoReadinessDeps {
    dnsLookup?: DnsLookupFn;
    fetchImpl?: FetchLike;
}
export declare function runCheckGeoReadiness(inputUrl: string, deps?: GeoReadinessDeps): Promise<GeoReadinessResult>;
export declare function formatGeoReadinessReport(result: GeoReadinessResult): string;
