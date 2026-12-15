import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SsrfError } from "./security/ssrf.js";
import { formatGeoReadinessReport, runCheckGeoReadiness, } from "./tools/checkGeoReadiness.js";
import { formatLlmsTxtReport, runCheckLlmsTxt, } from "./tools/checkLlmsTxt.js";
import { formatNgramAuditReport, runAuditNgramDensity, } from "./tools/auditNgramDensity.js";
export const SERVER_NAME = "citedpulse-mcp";
export const SERVER_VERSION = "1.0.0";
function formatToolError(toolName, err) {
    if (err instanceof SsrfError) {
        return {
            isError: true,
            content: [
                {
                    type: "text",
                    text: JSON.stringify({
                        error: err.code,
                        tool: toolName,
                        message: err.message,
                        blocked: true,
                    }, null, 2),
                },
            ],
        };
    }
    const message = err instanceof Error ? err.message : String(err);
    return {
        isError: true,
        content: [
            {
                type: "text",
                text: JSON.stringify({
                    error: "TOOL_EXECUTION_ERROR",
                    tool: toolName,
                    message,
                }, null, 2),
            },
        ],
    };
}
export function createServer() {
    const server = new McpServer({
        name: SERVER_NAME,
        version: SERVER_VERSION,
    });
    server.registerTool("check_geo_readiness", {
        title: "Check GEO Readiness",
        description: "Audit a public webpage's Generative Engine Optimization (GEO) readiness: checks /robots.txt AI crawler access (GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, ClaudeBot, CCBot, Google-Extended), static no-JS HTML readability and CSR SPA risk, JSON-LD types, /llms.txt, /llms-full.txt, Markdown alternates, canonical/hreflang, and returns a 0-100 score with prioritized fixes.",
        inputSchema: {
            url: z
                .string()
                .min(1)
                .describe("Full public HTTP(S) URL to audit (e.g. https://example.com)"),
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ url }) => {
        try {
            const result = await runCheckGeoReadiness(url);
            return {
                content: [
                    {
                        type: "text",
                        text: formatGeoReadinessReport(result),
                    },
                ],
            };
        }
        catch (err) {
            return formatToolError("check_geo_readiness", err);
        }
    });
    server.registerTool("check_llms_txt", {
        title: "Check llms.txt & llms-full.txt",
        description: "Inspect a domain's /llms.txt and /llms-full.txt files: reports HTTP status, content type, byte size, line count, estimated tokens, llmstxt.org format compliance (H1, blockquote summary, H2 sections, Markdown links), samples up to 8 links for liveness with SSRF protection, and returns a 0-100 score with fixes.",
        inputSchema: {
            domain: z
                .string()
                .min(1)
                .describe("Public domain or URL to inspect (e.g. citedpulse.com or https://citedpulse.com)"),
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ domain }) => {
        try {
            const result = await runCheckLlmsTxt(domain);
            return {
                content: [
                    {
                        type: "text",
                        text: formatLlmsTxtReport(result),
                    },
                ],
            };
        }
        catch (err) {
            return formatToolError("check_llms_txt", err);
        }
    });
    server.registerTool("audit_ngram_density", {
        title: "Audit 1/2/3-gram Keyword Density",
        description: "Fetch a public webpage's visible static text, compute Top 10 1-gram, 2-gram, and 3-gram frequency tables with density percentages, check exact and constituent ranking for target_keyword across n-gram orders, verify Title/H1/first-100-words placement, and return SEO/GEO optimization guidance.",
        inputSchema: {
            url: z
                .string()
                .min(1)
                .describe("Full public HTTP(S) URL to analyze (e.g. https://example.com)"),
            target_keyword: z
                .string()
                .min(1)
                .describe("Target SEO/GEO keyword or phrase to audit (e.g. ai search visibility)"),
        },
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
        },
    }, async ({ url, target_keyword }) => {
        try {
            const result = await runAuditNgramDensity(url, target_keyword);
            return {
                content: [
                    {
                        type: "text",
                        text: formatNgramAuditReport(result),
                    },
                ],
            };
        }
        catch (err) {
            return formatToolError("audit_ngram_density", err);
        }
    });
    return server;
}
