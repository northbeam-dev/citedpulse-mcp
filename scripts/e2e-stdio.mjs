import assert from "node:assert/strict";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function main() {
  const serverEntry = resolve(process.cwd(), "dist", "index.js");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverEntry],
    stderr: "pipe",
  });

  const client = new Client(
    { name: "citedpulse-mcp-e2e-client", version: "1.0.0" },
    { capabilities: {} }
  );

  await client.connect(transport);

  try {
    // 1. Verify listTools & readOnly annotations
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    console.log("Listed tools:", names);
    assert.deepEqual(names, [
      "audit_ngram_density",
      "check_geo_readiness",
      "check_llms_txt",
    ]);

    for (const tool of tools) {
      console.log(`Tool annotations [${tool.name}]:`, JSON.stringify(tool.annotations));
      assert.equal(
        tool.annotations?.readOnlyHint,
        true,
        `${tool.name} must declare annotations.readOnlyHint = true`
      );
      assert.equal(
        tool.annotations?.destructiveHint,
        false,
        `${tool.name} must declare annotations.destructiveHint = false`
      );
      assert.equal(
        tool.annotations?.idempotentHint,
        true,
        `${tool.name} must declare annotations.idempotentHint = true`
      );
    }

    // Helper to extract JSON block from tool text output
    const extractJson = (result) => {
      const text = result.content?.[0]?.text ?? "";
      const match = /```json\n([\s\S]+?)\n```/.exec(text);
      return match ? JSON.parse(match[1]) : JSON.parse(text);
    };

    // 2. Real public URL #1: https://citedpulse.com
    console.log("\n--- Live Test 1: https://citedpulse.com ---");
    const geo1 = await client.callTool({
      name: "check_geo_readiness",
      arguments: { url: "https://citedpulse.com" },
    });
    assert.notEqual(geo1.isError, true, "check_geo_readiness on citedpulse.com failed");
    const geo1Data = extractJson(geo1);
    console.log(
      `citedpulse.com check_geo_readiness -> HTTP ${geo1Data.httpStatus}, score=${geo1Data.score}/100 (${geo1Data.grade}), words=${geo1Data.htmlReadability.wordCount}, spaSuspected=${geo1Data.htmlReadability.spaRisk.suspectedBlankCsrSpa}, jsonLdTypes=${geo1Data.structuredSignals.jsonLd.types.join(",")}, llmsTxt=${geo1Data.structuredSignals.llmsTxt.exists}, blockedBots=${geo1Data.robotsTxt.summary.blocked}`
    );

    const llms1 = await client.callTool({
      name: "check_llms_txt",
      arguments: { domain: "citedpulse.com" },
    });
    assert.notEqual(llms1.isError, true, "check_llms_txt on citedpulse.com failed");
    const llms1Data = extractJson(llms1);
    console.log(
      `citedpulse.com check_llms_txt -> score=${llms1Data.score}/100 (${llms1Data.grade}), llmsTxtExists=${llms1Data.llmsTxt.exists} (${llms1Data.llmsTxt.sizeBytes}B, ~${llms1Data.llmsTxt.estimatedTokens} tok), llmsFullExists=${llms1Data.llmsFullTxt.exists}, sampledLinks=${llms1Data.linkSampling.sampledCount}, alive=${llms1Data.linkSampling.aliveCount}`
    );

    const ngram1 = await client.callTool({
      name: "audit_ngram_density",
      arguments: { url: "https://citedpulse.com", target_keyword: "ai search" },
    });
    assert.notEqual(ngram1.isError, true, "audit_ngram_density on citedpulse.com failed");
    const ngram1Data = extractJson(ngram1);
    console.log(
      `citedpulse.com audit_ngram_density ("ai search") -> totalWords=${ngram1Data.pageMetrics.totalWords}, exactCount=${ngram1Data.targetAnalysis.exactMatch.count}, rank=${ngram1Data.targetAnalysis.exactMatch.rank}, density=${ngram1Data.targetAnalysis.exactMatch.densityPercent}%, placement=${JSON.stringify(ngram1Data.targetAnalysis.placement)}`
    );

    // 3. Real public URL #2: https://llmstxt.org
    console.log("\n--- Live Test 2: https://llmstxt.org ---");
    const geo2 = await client.callTool({
      name: "check_geo_readiness",
      arguments: { url: "https://llmstxt.org" },
    });
    assert.notEqual(geo2.isError, true, "check_geo_readiness on llmstxt.org failed");
    const geo2Data = extractJson(geo2);
    console.log(
      `llmstxt.org check_geo_readiness -> HTTP ${geo2Data.httpStatus}, score=${geo2Data.score}/100 (${geo2Data.grade}), words=${geo2Data.htmlReadability.wordCount}, spaSuspected=${geo2Data.htmlReadability.spaRisk.suspectedBlankCsrSpa}, llmsTxt=${geo2Data.structuredSignals.llmsTxt.exists}`
    );

    const llms2 = await client.callTool({
      name: "check_llms_txt",
      arguments: { domain: "https://llmstxt.org" },
    });
    assert.notEqual(llms2.isError, true, "check_llms_txt on llmstxt.org failed");
    const llms2Data = extractJson(llms2);
    console.log(
      `llmstxt.org check_llms_txt -> score=${llms2Data.score}/100 (${llms2Data.grade}), llmsTxtExists=${llms2Data.llmsTxt.exists} (${llms2Data.llmsTxt.sizeBytes}B), h1="${llms2Data.formatValidation.h1Title}", sampledLinks=${llms2Data.linkSampling.sampledCount}, alive=${llms2Data.linkSampling.aliveCount}`
    );

    const ngram2 = await client.callTool({
      name: "audit_ngram_density",
      arguments: { url: "https://llmstxt.org", target_keyword: "llms txt" },
    });
    assert.notEqual(ngram2.isError, true, "audit_ngram_density on llmstxt.org failed");
    const ngram2Data = extractJson(ngram2);
    console.log(
      `llmstxt.org audit_ngram_density ("llms txt") -> totalWords=${ngram2Data.pageMetrics.totalWords}, exactCount=${ngram2Data.targetAnalysis.exactMatch.count}, rank=${ngram2Data.targetAnalysis.exactMatch.rank}, density=${ngram2Data.targetAnalysis.exactMatch.densityPercent}%, placement=${JSON.stringify(ngram2Data.targetAnalysis.placement)}`
    );

    // 4. SSRF Blocking E2E Verification
    console.log("\n--- SSRF Protection Tests ---");
    const ssrfCases = [
      {
        tool: "check_geo_readiness",
        args: { url: "http://127.0.0.1:8080/admin" },
      },
      {
        tool: "check_geo_readiness",
        args: { url: "http://169.254.169.254/latest/meta-data/" },
      },
      {
        tool: "check_llms_txt",
        args: { domain: "localhost" },
      },
      {
        tool: "audit_ngram_density",
        args: { url: "file:///etc/passwd", target_keyword: "root" },
      },
    ];

    for (const tc of ssrfCases) {
      const res = await client.callTool({ name: tc.tool, arguments: tc.args });
      assert.equal(res.isError, true, `Expected SSRF error for ${JSON.stringify(tc)}`);
      const payload = JSON.parse(res.content?.[0]?.text ?? "{}");
      assert.equal(payload.blocked, true, `Expected blocked=true for ${JSON.stringify(tc)}`);
      console.log(`SSRF Blocked [${tc.tool}] ${JSON.stringify(tc.args)} -> ${payload.error}: ${payload.message}`);
    }

    console.log("\nALL STDIO E2E CHECKS PASSED!");
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("E2E test failed:", err);
  process.exit(1);
});
