import test from "node:test";
import assert from "node:assert/strict";
import { auditRobotsTxt, evaluateBotAccess, parseRobotsTxt } from "../src/parsers/robots.js";

test("robots.txt: specific User-agent takes precedence over wildcard *", () => {
  const content = `
User-agent: *
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: OAI-SearchBot
Allow: /
`;
  const result = auditRobotsTxt({
    robotsUrl: "https://example.com/robots.txt",
    found: true,
    status: 200,
    content,
    targetPath: "/pricing",
  });

  const gptBot = result.botMatrix.find((b) => b.bot === "GPTBot");
  const oaiSearch = result.botMatrix.find((b) => b.bot === "OAI-SearchBot");
  const perplexity = result.botMatrix.find((b) => b.bot === "PerplexityBot");

  assert.equal(gptBot?.status, "blocked");
  assert.equal(gptBot?.matchedGroup, "GPTBot");
  assert.equal(oaiSearch?.status, "allowed");
  assert.equal(oaiSearch?.matchedGroup, "OAI-SearchBot");
  assert.equal(perplexity?.status, "allowed");
  assert.equal(perplexity?.matchedGroup, "*");
  assert.deepEqual(result.summary.blockedBots, ["GPTBot"]);
});

test("robots.txt: longest pattern match wins and Allow beats equal-length Disallow", () => {
  const parsed = parseRobotsTxt(`
User-agent: ClaudeBot
Disallow: /docs
Allow: /docs/public
Disallow: /exact
Allow: /exact
`);

  const nested = evaluateBotAccess(parsed, "ClaudeBot", "/docs/public/intro");
  assert.equal(nested.status, "allowed");
  assert.equal(nested.matchedRule, "Allow: /docs/public");

  const blocked = evaluateBotAccess(parsed, "ClaudeBot", "/docs/private");
  assert.equal(blocked.status, "blocked");
  assert.equal(blocked.matchedRule, "Disallow: /docs");

  const tie = evaluateBotAccess(parsed, "ClaudeBot", "/exact/page");
  assert.equal(tie.status, "allowed");
  assert.equal(tie.matchedRule, "Allow: /exact");
});

test("robots.txt: supports * wildcards, $ end anchor, and empty Disallow", () => {
  const parsed = parseRobotsTxt(`
User-agent: *
Disallow:

User-agent: CCBot
Disallow: /*.pdf$
Allow: /
`);

  const pdf = evaluateBotAccess(parsed, "CCBot", "/whitepaper/geo.pdf");
  assert.equal(pdf.status, "blocked");

  const html = evaluateBotAccess(parsed, "CCBot", "/whitepaper/geo.pdf.html");
  assert.equal(html.status, "allowed");

  const emptyDisallow = evaluateBotAccess(parsed, "PerplexityBot", "/blog");
  assert.equal(emptyDisallow.status, "allowed");
});

test("robots.txt: missing robots.txt marks all bots as unspecified", () => {
  const result = auditRobotsTxt({
    robotsUrl: "https://example.com/robots.txt",
    found: false,
    status: 404,
    content: "",
    targetPath: "/",
  });

  assert.equal(result.found, false);
  assert.equal(result.summary.blocked, 0);
  assert.equal(result.summary.unspecified, result.botMatrix.length);
});
