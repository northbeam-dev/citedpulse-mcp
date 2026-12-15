import test from "node:test";
import assert from "node:assert/strict";
import { extractHtmlSignals } from "../src/parsers/html.js";

test("html parser: extracts metadata, JSON-LD @graph & arrays, markdown alternate, hreflang, and visible text", () => {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <title>CitedPulse &mdash; GEO Readiness Audit</title>
    <meta name="description" content="Audit AI search readiness, robots.txt crawler rules, and llms.txt compliance." />
    <link rel="canonical" href="https://citedpulse.com/" />
    <link rel="alternate" hreflang="en" href="https://citedpulse.com/" />
    <link rel="alternate" hreflang="es" href="/es" />
    <link rel="alternate" type="text/markdown" href="/index.md" />
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "Organization", "name": "CitedPulse" },
          { "@type": ["WebApplication", "SoftwareApplication"], "name": "CitedPulse" }
        ]
      }
    </script>
    <script type="application/ld+json">
      { invalid json
    </script>
  </head>
  <body>
    <style>.hidden { display: none; }</style>
    <main>
      <h1><span>GEO Readiness</span> Checker</h1>
      <p>Verify whether AI crawlers can read your static HTML without JavaScript.</p>
    </main>
    <script>console.log("should not appear in visible text");</script>
  </body>
</html>`;

  const extracted = extractHtmlSignals(html, "https://citedpulse.com/");

  assert.equal(extracted.title, "CitedPulse — GEO Readiness Audit");
  assert.equal(
    extracted.metaDescription,
    "Audit AI search readiness, robots.txt crawler rules, and llms.txt compliance."
  );
  assert.equal(extracted.h1.count, 1);
  assert.deepEqual(extracted.h1.texts, ["GEO Readiness Checker"]);
  assert.equal(extracted.canonical, "https://citedpulse.com/");
  assert.equal(extracted.hreflang.length, 2);
  assert.equal(extracted.hreflang[1].href, "https://citedpulse.com/es");
  assert.equal(extracted.markdownAlternate.present, true);
  assert.deepEqual(extracted.markdownAlternate.hrefs, ["https://citedpulse.com/index.md"]);
  assert.equal(extracted.jsonLd.blockCount, 2);
  assert.equal(extracted.jsonLd.invalidBlocks, 1);
  assert.deepEqual(
    extracted.jsonLd.types.sort(),
    ["Organization", "SoftwareApplication", "WebApplication"]
  );
  assert.ok(!extracted.visibleText.includes("console.log"));
  assert.ok(!extracted.visibleText.includes("display: none"));
  assert.equal(extracted.spaRisk.suspectedBlankCsrSpa, false);
});

test("html parser: flags blank CSR SPA shells with high confidence", () => {
  const spaHtml = `<!doctype html>
<html>
  <head>
    <title>My React App</title>
    <script type="module" src="/assets/index-abc123.js"></script>
  </head>
  <body>
    <noscript>You need to enable JavaScript to run this app.</noscript>
    <div id="root"></div>
  </body>
</html>`;

  const extracted = extractHtmlSignals(spaHtml, "https://spa.example.com/");
  assert.equal(extracted.textMetrics.wordCount, 0);
  assert.equal(extracted.spaRisk.suspectedBlankCsrSpa, true);
  assert.equal(extracted.spaRisk.confidence, "high");
  assert.ok(extracted.spaRisk.signals.length >= 2);
});
