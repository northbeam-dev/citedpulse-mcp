import type { LookupAddress } from "node:dns";
import type { SafeFetchResult } from "../types.js";
export declare const USER_AGENT = "CitedPulse-MCP/1.0.0 (+https://citedpulse.com)";
export declare const DEFAULT_TIMEOUT_MS = 10000;
export declare const MAX_REDIRECTS = 5;
export declare const MAX_RESPONSE_BYTES: number;
export type DnsLookupFn = (hostname: string, options: {
    all: true;
    verbatim: true;
}) => Promise<LookupAddress[]>;
export type FetchLike = typeof fetch;
export declare class SsrfError extends Error {
    readonly code: string;
    constructor(message: string, code?: string);
}
export interface SafeFetchOptions {
    method?: "GET" | "HEAD";
    timeoutMs?: number;
    maxRedirects?: number;
    maxBytes?: number;
    accept?: string;
    dnsLookup?: DnsLookupFn;
    fetchImpl?: FetchLike;
}
export declare function isPrivateOrReservedIpv4(ip: string, options?: {
    allowTunFakeIp?: boolean;
}): boolean;
export declare function isPrivateOrReservedIpv6(ip: string): boolean;
export declare function isPrivateOrReservedIp(ip: string, options?: {
    allowTunFakeIp?: boolean;
}): boolean;
export declare function validateHostnameLiteral(rawHostname: string): string;
export declare function parseAndValidateUrlSyntax(rawUrl: string): URL;
export declare function assertSafeUrl(rawUrl: string, options?: {
    dnsLookup?: DnsLookupFn;
}): Promise<URL>;
export declare function normalizeDomainToOrigin(input: string): string;
export declare function safeFetch(rawUrl: string, options?: SafeFetchOptions): Promise<SafeFetchResult>;
