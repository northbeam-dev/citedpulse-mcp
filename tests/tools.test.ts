import test from "node:test";
import assert from "node:assert/strict";
import { runCheckGeoReadiness } from "../src/tools/checkGeoReadiness.js";
import { runCheckLlmsTxt } from "../src/tools/checkLlmsTxt.js";
import { runAuditNgramDensity } from "../src/tools/auditNgramDensity.js";
import type { DnsLookupFn, FetchLike } from "../src/security/ssrf.js";

const publicDns: DnsLookupFn = async () => [{ address: "93.184.216.34", family: 4 }];

test("tool check_geo_readiness: produces high score on well-configured SSR GEO site", async () => {
  const longCopy = new Array(320).fill("citation").join(" ");
  const mockFetch: FetchLike = async (input) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /\n", {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    }
    if (url.endsWith("/llms.txt")) {
      return new Response("# Demo\n\n> Summary\n", {
        status: 200,
        headers: { "content-type": "text/markdown" },
      });
    }
    if (url.endsWith("/llms-full.txt")) {
      return new Response("# Demo Full\n\nFull docs.", {
        status: 200,
        headers: { "content-type": "text/markdown" },
      });
    }
    return new Response(
      `<!doctype html>
      <html>
        <head>
          <title>Demo GEO Platform — AI Citation Diagnostics</title>
          <meta name="description" content="Audit GEO readiness, AI crawler access, llms.txt compliance, and static HTML readability." />
          <link rel="canonical" href="https://demo.example.com/" />
          <link rel="alternate" type="text/markdown" href="https://demo.example.com/index.md" />
          <script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":"WebApplication"}]}</script>
        </head>
        <body><h1>Demo GEO Platform</h1><p>${longCopy}</p></body>
      </html>`,
      { status: 200, headers: { "content-type": "text/html" } }
    );
  };

  const result = await runCheckGeoReadiness("https://demo.example.com/", {
    dnsLookup: publicDns,
    fetchImpl: mockFetch,
  });

  assert.equal(result.score, 100);
  assert.equal(result.grade, "A");
  assert.equal(result.robotsTxt.summary.blocked, 0);
  assert.equal(result.structuredSignals.llmsTxt.exists, true);
  assert.equal(result.structuredSignals.markdownAlternate.present, true);
});

test("tool check_llms_txt: handles HEAD->GET fallback, broken links, and SSRF-blocked link inside llms.txt", async () => {
  const llmsBody = `# Demo Site

> Demo site for AI agents.

## Docs
- [Working HEAD](https://demo.example.com/ok): Alive via HEAD
- [Fallback GET](https://demo.example.com/get-only): Rejects HEAD with 405
- [Broken Link](https://demo.example.com/missing): Returns 404
- [Internal Trap](http://127.0.0.1:8080/secret): Must be blocked by SSRF guard
`;

  const mockFetch: FetchLike = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "https://demo.example.com/llms.txt") {
      return new Response(llmsBody, {
        status: 200,
        headers: { "content-type": "text/markdown; charset=utf-8" },
      });
    }
    if (url === "https://demo.example.com/llms-full.txt") {
      return new Response("Not Found", { status: 404 });
    }
    if (url === "https://demo.example.com/ok") {
      return new Response(null, { status: 200 });
    }
    if (url === "https://demo.example.com/get-only") {
      if (method === "HEAD") return new Response(null, { status: 405 });
      return new Response("OK", { status: 200 });
    }
    if (url === "https://demo.example.com/missing") {
      return new Response("Not Found", { status: 404 });
    }
    return new Response("Not Found", { status: 404 });
  };

  const result = await runCheckLlmsTxt("demo.example.com", {
    dnsLookup: publicDns,
    fetchImpl: mockFetch,
  });

  assert.equal(result.llmsTxt.exists, true);
  assert.equal(result.llmsFullTxt.exists, false);
  assert.equal(result.linkSampling.sampledCount, 4);
  assert.equal(result.linkSampling.aliveCount, 2);
  assert.equal(result.linkSampling.brokenCount, 2);
  assert.equal(result.linkSampling.blockedBySsrfCount, 1);
  assert.equal(
    result.linkSampling.results.find((r) => r.url.includes("get-only"))?.method,
    "GET"
  );
  assert.equal(
    result.linkSampling.results.find((r) => r.url.includes("127.0.0.1"))?.method,
    "BLOCKED"
  );
});

test("tool audit_ngram_density: audits live HTML text and reports target keyword metrics", async () => {
  const mockFetch: FetchLike = async () =>
    new Response(
      `<!doctype html>
      <html>
        <head><title>GEO Readiness Audit Tool</title></head>
        <body>
          <h1>GEO Readiness Audit Checklist</h1>
          <p>Run a GEO readiness audit to verify crawler permissions. Every GEO readiness audit checks static HTML and structured data.</p>
        </body>
      </html>`,
      { status: 200, headers: { "content-type": "text/html" } }
    );

  const result = await runAuditNgramDensity(
    "https://demo.example.com/geo",
    "geo readiness audit",
    {
      dnsLookup: publicDns,
      fetchImpl: mockFetch,
    }
  );

  assert.equal(result.targetAnalysis.exactMatch.count, 3);
  assert.equal(result.targetAnalysis.exactMatch.rank, 1);
  assert.equal(result.targetAnalysis.placement.inTitle, true);
  assert.equal(result.targetAnalysis.placement.inH1, true);
  assert.equal(result.targetAnalysis.placement.inFirst100Words, true);
});
