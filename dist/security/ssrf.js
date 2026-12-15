import dns from "node:dns/promises";
import { isIP } from "node:net";
export const USER_AGENT = "CitedPulse-MCP/1.0.0 (+https://citedpulse.com)";
export const DEFAULT_TIMEOUT_MS = 10_000;
export const MAX_REDIRECTS = 5;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
export class SsrfError extends Error {
    code;
    constructor(message, code = "SSRF_BLOCKED") {
        super(message);
        this.name = "SsrfError";
        this.code = code;
    }
}
const BLOCKED_EXACT_HOSTNAMES = new Set([
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata",
    "metadata.google.internal",
    "metadata.goog",
    "instance-data",
    "broadcasthost",
]);
const BLOCKED_HOSTNAME_SUFFIXES = [
    ".localhost",
    ".local",
    ".internal",
    ".localdomain",
    ".home.arpa",
];
function stripBrackets(host) {
    if (host.startsWith("[") && host.endsWith("]")) {
        return host.slice(1, -1);
    }
    return host;
}
function parseIpv4ToUint32(ip) {
    const parts = ip.split(".");
    if (parts.length !== 4)
        return null;
    let value = 0;
    for (const part of parts) {
        if (!/^\d{1,3}$/.test(part))
            return null;
        const octet = Number(part);
        if (!Number.isInteger(octet) || octet < 0 || octet > 255)
            return null;
        value = (value << 8) | octet;
    }
    return value >>> 0;
}
export function isPrivateOrReservedIpv4(ip, options) {
    const n = parseIpv4ToUint32(ip);
    if (n === null)
        return true;
    const firstOctet = n >>> 24;
    const firstTwo = n >>> 16;
    const firstThree = n >>> 8;
    // 0.0.0.0/8 (Current network / unspecified)
    if (firstOctet === 0)
        return true;
    // 10.0.0.0/8 (Private RFC 1918)
    if (firstOctet === 10)
        return true;
    // 100.64.0.0/10 (Shared Address Space / CGNAT RFC 6598)
    if ((n >>> 22) === ((100 << 2) | 1))
        return true;
    // 127.0.0.0/8 (Loopback)
    if (firstOctet === 127)
        return true;
    // 169.254.0.0/16 (Link-local / Cloud IMDS)
    if (firstTwo === ((169 << 8) | 254))
        return true;
    // 172.16.0.0/12 (Private RFC 1918)
    if ((n >>> 20) === ((172 << 4) | 1))
        return true;
    // 192.0.0.0/24 (IETF Protocol Assignments)
    if (firstThree === (192 << 16))
        return true;
    // 192.0.2.0/24 (TEST-NET-1)
    if (firstThree === ((192 << 16) | 2))
        return true;
    // 192.168.0.0/16 (Private RFC 1918)
    if (firstTwo === ((192 << 8) | 168))
        return true;
    // 198.18.0.0/15 (RFC 2544 Benchmarking — also widely used by local TUN/Fake-IP proxies for DNS resolution)
    if (!options?.allowTunFakeIp && (n >>> 17) === ((198 << 7) | 9))
        return true;
    // 198.51.100.0/24 (TEST-NET-2)
    if (firstThree === ((198 << 16) | (51 << 8) | 100))
        return true;
    // 203.0.113.0/24 (TEST-NET-3)
    if (firstThree === ((203 << 16) | 113))
        return true;
    // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved / Broadcast 255.255.255.255)
    if (firstOctet >= 224)
        return true;
    return false;
}
function expandIpv6(rawIp) {
    const withoutZone = stripBrackets(rawIp).split("%")[0].toLowerCase();
    if (!withoutZone)
        return null;
    let working = withoutZone;
    // Convert trailing embedded IPv4 dotted-quad (e.g. ::ffff:127.0.0.1) to two 16-bit hex groups
    const lastColon = working.lastIndexOf(":");
    if (lastColon !== -1 && working.slice(lastColon + 1).includes(".")) {
        const ipv4Part = working.slice(lastColon + 1);
        const v4 = parseIpv4ToUint32(ipv4Part);
        if (v4 === null)
            return null;
        const high = ((v4 >>> 16) & 0xffff).toString(16);
        const low = (v4 & 0xffff).toString(16);
        working = `${working.slice(0, lastColon)}:${high}:${low}`;
    }
    const halves = working.split("::");
    if (halves.length > 2)
        return null;
    const parseSide = (side) => {
        if (!side)
            return [];
        const tokens = side.split(":");
        const groups = [];
        for (const token of tokens) {
            if (!/^[0-9a-f]{1,4}$/.test(token))
                return null;
            groups.push(parseInt(token, 16));
        }
        return groups;
    };
    if (halves.length === 1) {
        const groups = parseSide(halves[0]);
        if (!groups || groups.length !== 8)
            return null;
        return groups;
    }
    const left = parseSide(halves[0]);
    const right = parseSide(halves[1]);
    if (!left || !right)
        return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1)
        return null;
    return [...left, ...new Array(missing).fill(0), ...right];
}
function groupsToIpv4(high, low) {
    return `${(high >>> 8) & 0xff}.${high & 0xff}.${(low >>> 8) & 0xff}.${low & 0xff}`;
}
export function isPrivateOrReservedIpv6(ip) {
    const groups = expandIpv6(ip);
    if (!groups)
        return true;
    const isAllZeroPrefix = (count) => {
        for (let i = 0; i < count; i++) {
            if (groups[i] !== 0)
                return false;
        }
        return true;
    };
    // ::/128 (Unspecified)
    if (isAllZeroPrefix(8))
        return true;
    // ::1/128 (Loopback)
    if (isAllZeroPrefix(7) && groups[7] === 1)
        return true;
    // ::ffff:0:0/96 (IPv4-mapped IPv6)
    if (isAllZeroPrefix(5) && groups[5] === 0xffff) {
        return isPrivateOrReservedIpv4(groupsToIpv4(groups[6], groups[7]));
    }
    // ::ffff:0:0:0/96 (IPv4-translated IPv6)
    if (isAllZeroPrefix(4) && groups[4] === 0xffff && groups[5] === 0) {
        return isPrivateOrReservedIpv4(groupsToIpv4(groups[6], groups[7]));
    }
    // ::/96 (Deprecated IPv4-compatible IPv6)
    if (isAllZeroPrefix(6)) {
        return isPrivateOrReservedIpv4(groupsToIpv4(groups[6], groups[7]));
    }
    // 64:ff9b::/96 (NAT64 well-known prefix)
    if (groups[0] === 0x0064 &&
        groups[1] === 0xff9b &&
        groups[2] === 0 &&
        groups[3] === 0 &&
        groups[4] === 0 &&
        groups[5] === 0) {
        return isPrivateOrReservedIpv4(groupsToIpv4(groups[6], groups[7]));
    }
    // 2002::/16 (6to4 embedding IPv4 in groups 1..2)
    if (groups[0] === 0x2002) {
        return isPrivateOrReservedIpv4(groupsToIpv4(groups[1], groups[2]));
    }
    // 100::/64 (Discard-Only Address Block)
    if (groups[0] === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) {
        return true;
    }
    // 2001:db8::/32 (Documentation)
    if (groups[0] === 0x2001 && groups[1] === 0x0db8)
        return true;
    // fc00::/7 (Unique Local Address fc00:: - fdff::)
    if ((groups[0] & 0xfe00) === 0xfc00)
        return true;
    // fe80::/10 (Link-Local fe80:: - febf::)
    if ((groups[0] & 0xffc0) === 0xfe80)
        return true;
    // fec0::/10 (Deprecated Site-Local)
    if ((groups[0] & 0xffc0) === 0xfec0)
        return true;
    // ff00::/8 (Multicast)
    if ((groups[0] & 0xff00) === 0xff00)
        return true;
    return false;
}
export function isPrivateOrReservedIp(ip, options) {
    const clean = stripBrackets(ip.trim()).split("%")[0];
    const version = isIP(clean);
    if (version === 4)
        return isPrivateOrReservedIpv4(clean, options);
    if (version === 6)
        return isPrivateOrReservedIpv6(clean);
    return true;
}
export function validateHostnameLiteral(rawHostname) {
    const withoutBrackets = stripBrackets(rawHostname.trim()).toLowerCase();
    const normalized = withoutBrackets.replace(/\.+$/, "");
    if (!normalized) {
        throw new SsrfError("Blocked empty hostname.", "INVALID_HOST");
    }
    if (BLOCKED_EXACT_HOSTNAMES.has(normalized)) {
        throw new SsrfError(`Blocked disallowed local/internal hostname: ${normalized}`, "BLOCKED_HOST");
    }
    for (const suffix of BLOCKED_HOSTNAME_SUFFIXES) {
        if (normalized.endsWith(suffix)) {
            throw new SsrfError(`Blocked disallowed local/internal hostname suffix: ${normalized}`, "BLOCKED_HOST");
        }
    }
    const ipVersion = isIP(normalized.split("%")[0]);
    if (ipVersion !== 0) {
        if (isPrivateOrReservedIp(normalized)) {
            throw new SsrfError(`Blocked private, loopback, link-local, or reserved IP address: ${normalized}`, "BLOCKED_IP");
        }
        return normalized;
    }
    if (!normalized.includes(".")) {
        throw new SsrfError(`Blocked single-label non-public hostname: ${normalized}`, "BLOCKED_HOST");
    }
    return normalized;
}
export function parseAndValidateUrlSyntax(rawUrl) {
    let parsed;
    try {
        parsed = new URL(rawUrl.trim());
    }
    catch {
        throw new SsrfError(`Invalid URL syntax: ${rawUrl}`, "INVALID_URL");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new SsrfError(`Blocked unsupported URL protocol "${parsed.protocol}". Only http: and https: are allowed.`, "BLOCKED_PROTOCOL");
    }
    if (parsed.username || parsed.password) {
        throw new SsrfError("Blocked URL containing embedded credentials.", "BLOCKED_CREDENTIALS");
    }
    validateHostnameLiteral(parsed.hostname);
    return parsed;
}
export async function assertSafeUrl(rawUrl, options) {
    const parsed = parseAndValidateUrlSyntax(rawUrl);
    const host = stripBrackets(parsed.hostname.toLowerCase()).replace(/\.+$/, "");
    // IP literals were already validated in validateHostnameLiteral
    if (isIP(host.split("%")[0]) !== 0) {
        return parsed;
    }
    const lookupFn = options?.dnsLookup ??
        ((hostname, opts) => dns.lookup(hostname, opts));
    let records;
    try {
        records = await lookupFn(host, { all: true, verbatim: true });
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(`DNS resolution failed for "${host}": ${message}`);
    }
    if (!records || records.length === 0) {
        throw new Error(`DNS resolution returned no IP addresses for "${host}".`);
    }
    for (const record of records) {
        if (isPrivateOrReservedIp(record.address, { allowTunFakeIp: true })) {
            throw new SsrfError(`Blocked hostname "${host}" because DNS resolved to private or reserved IP address: ${record.address}`, "BLOCKED_DNS_IP");
        }
    }
    return parsed;
}
export function normalizeDomainToOrigin(input) {
    const trimmed = input.trim();
    if (!trimmed) {
        throw new SsrfError("Domain input cannot be empty.", "INVALID_URL");
    }
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
    const parsed = parseAndValidateUrlSyntax(withScheme);
    return parsed.origin;
}
async function readBodyWithLimit(response, maxBytes) {
    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader) {
        const declared = Number(contentLengthHeader);
        if (Number.isFinite(declared) && declared > maxBytes) {
            await response.body?.cancel().catch(() => undefined);
            throw new Error(`Response Content-Length (${declared} bytes) exceeds maximum allowed limit of ${maxBytes} bytes.`);
        }
    }
    if (!response.body) {
        return { text: "", sizeBytes: 0 };
    }
    const reader = response.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            if (!value)
                continue;
            totalBytes += value.byteLength;
            if (totalBytes > maxBytes) {
                await reader.cancel().catch(() => undefined);
                throw new Error(`Response body exceeded maximum allowed size of ${maxBytes} bytes.`);
            }
            chunks.push(value);
        }
    }
    finally {
        reader.releaseLock();
    }
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    const decoder = new TextDecoder("utf-8", { fatal: false });
    return {
        text: decoder.decode(merged),
        sizeBytes: totalBytes,
    };
}
export async function safeFetch(rawUrl, options) {
    const method = options?.method ?? "GET";
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxRedirects = options?.maxRedirects ?? MAX_REDIRECTS;
    const maxBytes = options?.maxBytes ?? MAX_RESPONSE_BYTES;
    const fetchImpl = options?.fetchImpl ?? fetch;
    let currentUrl = rawUrl.trim();
    const redirects = [];
    for (let hop = 0; hop <= maxRedirects; hop++) {
        const validatedUrl = await assertSafeUrl(currentUrl, {
            dnsLookup: options?.dnsLookup,
        });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        let response;
        try {
            response = await fetchImpl(validatedUrl.toString(), {
                method,
                redirect: "manual",
                signal: controller.signal,
                headers: {
                    "User-Agent": USER_AGENT,
                    Accept: options?.accept ?? "*/*",
                    "Accept-Language": "en-US,en;q=0.9",
                },
            });
        }
        catch (err) {
            clearTimeout(timer);
            if (err instanceof Error && err.name === "AbortError") {
                throw new Error(`Request to ${validatedUrl.toString()} timed out after ${timeoutMs}ms.`);
            }
            const message = err instanceof Error ? err.message : String(err);
            throw new Error(`Network request failed for ${validatedUrl.toString()}: ${message}`);
        }
        const isRedirect = response.status === 301 ||
            response.status === 302 ||
            response.status === 303 ||
            response.status === 307 ||
            response.status === 308;
        const location = response.headers.get("location");
        if (isRedirect && location) {
            clearTimeout(timer);
            await response.body?.cancel().catch(() => undefined);
            if (hop >= maxRedirects) {
                throw new Error(`Exceeded maximum redirect limit (${maxRedirects}) starting from ${rawUrl}.`);
            }
            let nextUrl;
            try {
                nextUrl = new URL(location, validatedUrl).toString();
            }
            catch {
                throw new SsrfError(`Invalid redirect Location header: ${location}`, "INVALID_REDIRECT");
            }
            redirects.push(nextUrl);
            currentUrl = nextUrl;
            continue;
        }
        try {
            const headers = {};
            response.headers.forEach((value, key) => {
                headers[key.toLowerCase()] = value;
            });
            const contentType = headers["content-type"] ?? "";
            if (method === "HEAD") {
                await response.body?.cancel().catch(() => undefined);
                const contentLength = Number(headers["content-length"] ?? "0");
                return {
                    initialUrl: rawUrl,
                    finalUrl: validatedUrl.toString(),
                    redirects,
                    status: response.status,
                    ok: response.ok,
                    contentType,
                    headers,
                    body: "",
                    sizeBytes: Number.isFinite(contentLength) ? contentLength : 0,
                };
            }
            const { text, sizeBytes } = await readBodyWithLimit(response, maxBytes);
            return {
                initialUrl: rawUrl,
                finalUrl: validatedUrl.toString(),
                redirects,
                status: response.status,
                ok: response.ok,
                contentType,
                headers,
                body: text,
                sizeBytes,
            };
        }
        finally {
            clearTimeout(timer);
        }
    }
    throw new Error(`Exceeded maximum redirect limit (${maxRedirects}).`);
}
