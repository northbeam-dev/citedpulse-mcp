import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLlmsFileStats,
  isLikelyHtmlFallback,
  validateLlmsTxtFormat,
} from "../src/parsers/llms.js";

test("llms.txt parser: validates spec-compliant llmstxt.org document", () => {
  const md = `# CitedPulse

> CitedPulse audits Generative Engine Optimization (GEO) readiness and AI search citations.

## Core Tools
- [GEO Checker](https://citedpulse.com/): Audit AI crawler access and static HTML readability
- [Markdown Guide](/guides/geo.md): Step-by-step guide to AI visibility

## Legal
- [Privacy Policy](https://citedpulse.com/privacy)
`;

  const parsed = validateLlmsTxtFormat(md, "https://citedpulse.com");
  assert.equal(parsed.hasH1, true);
  assert.equal(parsed.h1Title, "CitedPulse");
  assert.equal(parsed.hasBlockquoteSummary, true);
  assert.ok(parsed.blockquoteSummary?.includes("Generative Engine Optimization"));
  assert.equal(parsed.hasH2Sections, true);
  assert.deepEqual(parsed.h2Sections, ["Core Tools", "Legal"]);
  assert.equal(parsed.totalLinks, 3);
  assert.equal(parsed.linksWithDescription, 2);
  assert.equal(parsed.invalidUrlCount, 0);
  assert.equal(parsed.links[1].resolvedUrl, "https://citedpulse.com/guides/geo.md");
});

test("llms.txt parser: detects SPA HTML 200 fallback as non-existent", () => {
  const htmlBody = "<!DOCTYPE html><html><head><title>App</title></head><body><div id='root'></div></body></html>";
  assert.equal(isLikelyHtmlFallback("text/html; charset=utf-8", htmlBody), true);
  assert.equal(isLikelyHtmlFallback("text/plain", htmlBody), true);

  const stats = buildLlmsFileStats({
    url: "https://spa.example.com/llms.txt",
    status: 200,
    ok: true,
    contentType: "text/html; charset=utf-8",
    body: htmlBody,
    sizeBytes: htmlBody.length,
  });

  assert.equal(stats.isHtmlFallback, true);
  assert.equal(stats.exists, false);
  assert.equal(stats.estimatedTokens, 0);
});
