import test from "node:test";
import assert from "node:assert/strict";
import {
  assertSafeUrl,
  isPrivateOrReservedIp,
  normalizeDomainToOrigin,
  safeFetch,
  SsrfError,
  type DnsLookupFn,
  type FetchLike,
} from "../src/security/ssrf.js";

const publicDns: DnsLookupFn = async () => [{ address: "93.184.216.34", family: 4 }];

test("SSRF: rejects non-HTTP(S) protocols", async () => {
  const disallowed = [
    "file:///etc/passwd",
    "ftp://example.com/file.txt",
    "data:text/html,<script>alert(1)</script>",
    "javascript:alert(1)",
    "gopher://127.0.0.1:6379/_INFO",
  ];

  for (const url of disallowed) {
    await assert.rejects(
      () => assertSafeUrl(url, { dnsLookup: publicDns }),
      (err: unknown) => err instanceof SsrfError && err.code === "BLOCKED_PROTOCOL",
      `Expected protocol block for ${url}`
    );
  }
});

test("SSRF: rejects localhost, .local, .internal, .localhost, and single-label hosts", async () => {
  const disallowed = [
    "http://localhost/",
    "http://localhost:8080/admin",
    "http://LOCALHOST./",
    "http://app.localhost/",
    "http://printer.local/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://service.internal/",
    "http://redis:6379/",
  ];

  for (const url of disallowed) {
    await assert.rejects(
      () => assertSafeUrl(url, { dnsLookup: publicDns }),
      (err: unknown) => err instanceof SsrfError && err.code === "BLOCKED_HOST",
      `Expected hostname block for ${url}`
    );
  }
});

test("SSRF: rejects private, loopback, link-local, CGNAT, and reserved IPv4/IPv6 literals", async () => {
  const blockedIps = [
    "0.0.0.0",
    "10.0.0.1",
    "100.64.0.1",
    "127.0.0.1",
    "127.255.255.254",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "fc00::1",
    "fd12:3456:789a::1",
    "fe80::1",
    "fe80::1%en0",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:10.0.0.5",
    "::ffff:192.168.0.1",
    "64:ff9b::10.0.0.1",
    "2002:0a00:0001::1",
  ];

  for (const ip of blockedIps) {
    assert.equal(
      isPrivateOrReservedIp(ip),
      true,
      `Expected ${ip} to be classified as private/reserved`
    );
  }

  const publicIps = ["93.184.216.34", "1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"];
  for (const ip of publicIps) {
    assert.equal(
      isPrivateOrReservedIp(ip),
      false,
      `Expected ${ip} to be classified as public`
    );
  }

  await assert.rejects(
    () => assertSafeUrl("http://127.0.0.1:8080/"),
    SsrfError
  );
  await assert.rejects(
    () => assertSafeUrl("http://169.254.169.254/latest/meta-data/"),
    SsrfError
  );
  await assert.rejects(
    () => assertSafeUrl("http://[::1]:3000/"),
    SsrfError
  );
  await assert.rejects(
    () => assertSafeUrl("http://[::ffff:127.0.0.1]/"),
    SsrfError
  );
});

test("SSRF: rejects hostname whose DNS lookup returns any private IP", async () => {
  const rebindingDns: DnsLookupFn = async () => [
    { address: "93.184.216.34", family: 4 },
    { address: "10.0.0.42", family: 4 },
  ];

  await assert.rejects(
    () => assertSafeUrl("https://evil-rebind.example.com/", { dnsLookup: rebindingDns }),
    (err: unknown) => err instanceof SsrfError && err.code === "BLOCKED_DNS_IP"
  );
});

test("SSRF: re-validates every HTTP redirect hop and blocks redirect to private IP", async () => {
  const mockFetch: FetchLike = async () =>
    new Response(null, {
      status: 302,
      headers: { location: "http://169.254.169.254/latest/meta-data/" },
    });

  await assert.rejects(
    () =>
      safeFetch("https://public.example.com/start", {
        dnsLookup: publicDns,
        fetchImpl: mockFetch,
      }),
    (err: unknown) => err instanceof SsrfError && err.code === "BLOCKED_IP"
  );
});

test("SSRF: enforces maximum redirect hop limit (5 hops)", async () => {
  let hopCount = 0;
  const mockFetch: FetchLike = async () => {
    hopCount++;
    return new Response(null, {
      status: 302,
      headers: { location: `https://public.example.com/hop-${hopCount}` },
    });
  };

  await assert.rejects(
    () =>
      safeFetch("https://public.example.com/hop-0", {
        dnsLookup: publicDns,
        fetchImpl: mockFetch,
        maxRedirects: 5,
      }),
    /maximum redirect limit/i
  );
});

test("SSRF: enforces maximum response body byte limit", async () => {
  const mockFetch: FetchLike = async () =>
    new Response("x".repeat(2048), {
      status: 200,
      headers: { "content-type": "text/plain" },
    });

  await assert.rejects(
    () =>
      safeFetch("https://public.example.com/big", {
        dnsLookup: publicDns,
        fetchImpl: mockFetch,
        maxBytes: 1024,
      }),
    /maximum allowed size/i
  );
});

test("SSRF: normalizeDomainToOrigin normalizes bare domain and rejects private targets", () => {
  assert.equal(normalizeDomainToOrigin("citedpulse.com"), "https://citedpulse.com");
  assert.equal(
    normalizeDomainToOrigin("https://citedpulse.com/pricing?plan=pro"),
    "https://citedpulse.com"
  );
  assert.throws(() => normalizeDomainToOrigin("127.0.0.1:8080"), SsrfError);
  assert.throws(() => normalizeDomainToOrigin("file:///etc/passwd"), SsrfError);
});
