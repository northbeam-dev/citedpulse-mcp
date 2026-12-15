import { extractHtmlSignals } from "../parsers/html.js";
import { isLikelyHtmlFallback } from "../parsers/llms.js";
import { auditRobotsTxt } from "../parsers/robots.js";
import { assertSafeUrl, safeFetch, } from "../security/ssrf.js";
const CITEDPULSE_REFERENCE = {
    url: "https://citedpulse.com",
    note: "For multi-engine AI citation auditing across ChatGPT, Perplexity, Claude, and Gemini, see https://citedpulse.com.",
};
function toGrade(score) {
    if (score >= 90)
        return "A";
    if (score >= 75)
        return "B";
    if (score >= 60)
        return "C";
    if (score >= 40)
        return "D";
    return "F";
}
async function probeResource(url, deps) {
    try {
        const res = await safeFetch(url, {
            timeoutMs: 8_000,
            maxBytes: 1024 * 1024,
            accept: "text/plain,text/markdown;q=0.9,*/*;q=0.8",
            dnsLookup: deps?.dnsLookup,
            fetchImpl: deps?.fetchImpl,
        });
        const isHtmlFallback = res.ok && isLikelyHtmlFallback(res.contentType, res.body);
        const exists = res.ok && !isHtmlFallback && res.body.trim().length > 0;
        return {
            probe: {
                url: res.finalUrl,
                exists,
                status: res.status,
                contentType: res.contentType,
                sizeBytes: res.sizeBytes,
                isHtmlFallback,
            },
            body: exists ? res.body : "",
        };
    }
    catch {
        return {
            probe: {
                url,
                exists: false,
                status: 0,
                contentType: "",
                sizeBytes: 0,
                isHtmlFallback: false,
            },
            body: "",
        };
    }
}
export async function runCheckGeoReadiness(inputUrl, deps) {
    const initialParsed = await assertSafeUrl(inputUrl, {
        dnsLookup: deps?.dnsLookup,
    });
    const pageRes = await safeFetch(initialParsed.toString(), {
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        dnsLookup: deps?.dnsLookup,
        fetchImpl: deps?.fetchImpl,
    });
    const finalParsed = new URL(pageRes.finalUrl);
    const origin = finalParsed.origin;
    const targetPath = `${finalParsed.pathname}${finalParsed.search}`;
    const [robotsProbe, llmsProbe, llmsFullProbe] = await Promise.all([
        probeResource(`${origin}/robots.txt`, deps),
        probeResource(`${origin}/llms.txt`, deps),
        probeResource(`${origin}/llms-full.txt`, deps),
    ]);
    const robotsTxt = auditRobotsTxt({
        robotsUrl: `${origin}/robots.txt`,
        found: robotsProbe.probe.exists,
        status: robotsProbe.probe.status,
        content: robotsProbe.body,
        targetPath,
    });
    const html = extractHtmlSignals(pageRes.body, pageRes.finalUrl);
    // Scoring: AI Crawler Access (30 pts)
    let crawlerScore = robotsTxt.found ? 30 : 25;
    const criticalSearchBots = new Set([
        "OAI-SearchBot",
        "ChatGPT-User",
        "PerplexityBot",
        "Perplexity-User",
        "Claude-SearchBot",
        "Claude-User",
    ]);
    for (const bot of robotsTxt.botMatrix) {
        if (bot.status === "blocked") {
            crawlerScore -= criticalSearchBots.has(bot.bot) ? 5 : 3;
        }
    }
    crawlerScore = Math.max(0, Math.min(30, crawlerScore));
    // Scoring: Static No-JS HTML Readability (30 pts)
    let readabilityScore = 0;
    if (pageRes.ok)
        readabilityScore += 5;
    if (!html.spaRisk.suspectedBlankCsrSpa) {
        if (html.textMetrics.wordCount >= 300)
            readabilityScore += 10;
        else if (html.textMetrics.wordCount >= 100)
            readabilityScore += 6;
        else if (html.textMetrics.wordCount >= 40)
            readabilityScore += 3;
    }
    if (html.title) {
        readabilityScore +=
            html.titleLength >= 10 && html.titleLength <= 65 ? 5 : 3;
    }
    if (html.h1.count === 1)
        readabilityScore += 5;
    else if (html.h1.count > 1)
        readabilityScore += 3;
    if (html.metaDescription) {
        readabilityScore +=
            html.metaDescriptionLength >= 50 && html.metaDescriptionLength <= 165
                ? 5
                : 3;
    }
    readabilityScore = Math.max(0, Math.min(30, readabilityScore));
    // Scoring: Structured Data & Canonical Signals (20 pts)
    let structuredScore = 0;
    if (html.jsonLd.types.length >= 2)
        structuredScore += 12;
    else if (html.jsonLd.types.length === 1)
        structuredScore += 9;
    structuredScore -= html.jsonLd.invalidBlocks * 3;
    structuredScore = Math.max(0, structuredScore);
    if (html.canonical) {
        structuredScore += 8;
    }
    structuredScore = Math.max(0, Math.min(20, structuredScore));
    // Scoring: AI Machine-Readability Signals (20 pts)
    let machineScore = 0;
    if (llmsProbe.probe.exists)
        machineScore += 10;
    if (llmsFullProbe.probe.exists)
        machineScore += 5;
    if (html.markdownAlternate.present)
        machineScore += 5;
    const score = crawlerScore + readabilityScore + structuredScore + machineScore;
    // Prioritized recommendations
    const recommendations = [];
    if (robotsTxt.summary.blockedBots.length > 0) {
        recommendations.push({
            priority: "high",
            area: "robots.txt",
            issue: `AI crawlers blocked on ${targetPath}: ${robotsTxt.summary.blockedBots.join(", ")}.`,
            recommendation: "Allow AI search and retrieval crawlers (especially OAI-SearchBot, ChatGPT-User, PerplexityBot, ClaudeBot, and CCBot) in /robots.txt if you want your pages cited in AI answers.",
        });
    }
    else if (!robotsTxt.found) {
        recommendations.push({
            priority: "low",
            area: "robots.txt",
            issue: "No valid /robots.txt found at origin.",
            recommendation: "Publish a /robots.txt file explicitly declaring Allow: / for major AI search crawlers and linking your XML sitemap.",
        });
    }
    if (html.spaRisk.suspectedBlankCsrSpa) {
        recommendations.push({
            priority: "high",
            area: "No-JS HTML Readability",
            issue: `Suspected blank client-rendered SPA (${html.textMetrics.wordCount} static words; confidence: ${html.spaRisk.confidence}).`,
            recommendation: "Most AI crawlers do not execute client-side JavaScript. Enable SSR, SSG, or edge HTML injection so key copy, headings, tables, and FAQs appear in raw HTML.",
        });
    }
    else if (html.textMetrics.wordCount < 300) {
        recommendations.push({
            priority: "medium",
            area: "No-JS HTML Readability",
            issue: `Low static body copy without JavaScript (${html.textMetrics.wordCount} words).`,
            recommendation: "Expand static HTML copy with clear, answer-first definitions, concrete specs, and structured FAQs so AI retrievers can quote factual claims directly.",
        });
    }
    if (html.h1.count === 0) {
        recommendations.push({
            priority: "high",
            area: "HTML Headings",
            issue: "No <h1> element found in static HTML.",
            recommendation: "Include a single descriptive <h1> matching the page's primary topic and user intent.",
        });
    }
    else if (html.h1.count > 1) {
        recommendations.push({
            priority: "low",
            area: "HTML Headings",
            issue: `Multiple <h1> tags detected (${html.h1.count}).`,
            recommendation: "Keep one primary <h1> per page and use <h2>/<h3> for sub-sections to establish a clean semantic hierarchy.",
        });
    }
    if (!html.title) {
        recommendations.push({
            priority: "high",
            area: "Metadata",
            issue: "Missing <title> tag in static HTML.",
            recommendation: "Add a unique <title> tag (ideally 30–65 characters).",
        });
    }
    else if (html.titleLength > 65) {
        recommendations.push({
            priority: "low",
            area: "Metadata",
            issue: `<title> length is ${html.titleLength} characters (over 65).`,
            recommendation: "Trim <title> to 65 characters or fewer so search and AI citations display it without truncation.",
        });
    }
    if (!html.metaDescription) {
        recommendations.push({
            priority: "medium",
            area: "Metadata",
            issue: "Missing <meta name=\"description\"> tag.",
            recommendation: "Add a concise factual meta description (120–160 characters) summarizing what the page provides.",
        });
    }
    if (html.jsonLd.blockCount === 0) {
        recommendations.push({
            priority: "medium",
            area: "Structured Data",
            issue: "No JSON-LD (<script type=\"application/ld+json\">) found.",
            recommendation: "Add valid Schema.org JSON-LD (e.g., Organization, WebApplication, Article, or FAQPage) to disambiguate your brand entity and facts.",
        });
    }
    else if (html.jsonLd.invalidBlocks > 0) {
        recommendations.push({
            priority: "high",
            area: "Structured Data",
            issue: `${html.jsonLd.invalidBlocks} JSON-LD block(s) failed JSON parsing.`,
            recommendation: "Fix malformed JSON-LD syntax so search engines and AI parsers can reliably read your structured entities.",
        });
    }
    if (!html.canonical) {
        recommendations.push({
            priority: "medium",
            area: "Canonicalization",
            issue: "Missing <link rel=\"canonical\"> tag.",
            recommendation: "Declare an absolute self-referencing canonical URL to consolidate citation and indexing signals.",
        });
    }
    if (!llmsProbe.probe.exists) {
        recommendations.push({
            priority: "medium",
            area: "AI Discovery (llms.txt)",
            issue: llmsProbe.probe.isHtmlFallback
                ? "/llms.txt returned an HTML fallback page instead of plain Markdown."
                : "/llms.txt is missing at the site root.",
            recommendation: "Publish a spec-compliant /llms.txt index following llmstxt.org with an H1 title, blockquote summary, H2 sections, and curated links.",
        });
    }
    if (!llmsFullProbe.probe.exists) {
        recommendations.push({
            priority: "low",
            area: "AI Discovery (llms-full.txt)",
            issue: "/llms-full.txt is not published.",
            recommendation: "Optionally expose /llms-full.txt with consolidated Markdown documentation for single-request LLM ingestion.",
        });
    }
    if (!html.markdownAlternate.present) {
        recommendations.push({
            priority: "low",
            area: "Markdown Alternate",
            issue: "No <link rel=\"alternate\" type=\"text/markdown\"> tag found.",
            recommendation: "Expose a clean Markdown mirror for key pages and link it via <link rel=\"alternate\" type=\"text/markdown\" href=\"...\" /> for AI agents.",
        });
    }
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    recommendations.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
    return {
        inputUrl,
        finalUrl: pageRes.finalUrl,
        httpStatus: pageRes.status,
        score,
        grade: toGrade(score),
        scoreBreakdown: {
            aiCrawlerAccess: { score: crawlerScore, max: 30 },
            staticHtmlReadability: { score: readabilityScore, max: 30 },
            structuredDataAndCanonical: { score: structuredScore, max: 20 },
            machineReadableSignals: { score: machineScore, max: 20 },
        },
        robotsTxt,
        htmlReadability: {
            title: html.title,
            titleLength: html.titleLength,
            metaDescription: html.metaDescription,
            metaDescriptionLength: html.metaDescriptionLength,
            h1: html.h1,
            charCount: html.textMetrics.charCount,
            wordCount: html.textMetrics.wordCount,
            spaRisk: html.spaRisk,
        },
        structuredSignals: {
            jsonLd: html.jsonLd,
            llmsTxt: llmsProbe.probe,
            llmsFullTxt: llmsFullProbe.probe,
            markdownAlternate: html.markdownAlternate,
            canonical: html.canonical,
            hreflang: html.hreflang,
        },
        topRecommendations: recommendations.slice(0, 6),
        reference: CITEDPULSE_REFERENCE,
    };
}
export function formatGeoReadinessReport(result) {
    const lines = [
        `# GEO Readiness Report: ${result.finalUrl}`,
        "",
        `- **Overall Score:** ${result.score}/100 (Grade ${result.grade})`,
        `- **HTTP Status:** ${result.httpStatus}`,
        `- **Breakdown:** AI Crawler Access ${result.scoreBreakdown.aiCrawlerAccess.score}/30 | Static HTML ${result.scoreBreakdown.staticHtmlReadability.score}/30 | Structured Data & Canonical ${result.scoreBreakdown.structuredDataAndCanonical.score}/20 | Machine-Readable Signals ${result.scoreBreakdown.machineReadableSignals.score}/20`,
        "",
        "## 1. AI Crawler Matrix (`/robots.txt`)",
        `- **robots.txt:** ${result.robotsTxt.found ? `Found (HTTP ${result.robotsTxt.status})` : `Not found (HTTP ${result.robotsTxt.status || "N/A"})`}`,
        `- **Summary:** ${result.robotsTxt.summary.allowed} allowed, ${result.robotsTxt.summary.blocked} blocked, ${result.robotsTxt.summary.unspecified} unspecified`,
        "",
        "| Bot | Owner | Category | Status | Matched Group | Matched Rule |",
        "| --- | --- | --- | --- | --- | --- |",
        ...result.robotsTxt.botMatrix.map((b) => `| ${b.bot} | ${b.owner} | ${b.category} | ${b.status} | ${b.matchedGroup ?? "-"} | ${b.matchedRule ?? "-"} |`),
        "",
        "## 2. Static No-JS HTML Readability",
        `- **Title (${result.htmlReadability.titleLength} chars):** ${result.htmlReadability.title ?? "(missing)"}`,
        `- **Meta Description (${result.htmlReadability.metaDescriptionLength} chars):** ${result.htmlReadability.metaDescription ?? "(missing)"}`,
        `- **H1 Count:** ${result.htmlReadability.h1.count}${result.htmlReadability.h1.texts.length > 0 ? ` — ${result.htmlReadability.h1.texts.map((t) => `"${t}"`).join(", ")}` : ""}`,
        `- **Static Text (no JS):** ${result.htmlReadability.wordCount} words (${result.htmlReadability.charCount} chars)`,
        `- **Blank CSR SPA Suspected:** ${result.htmlReadability.spaRisk.suspectedBlankCsrSpa ? `YES (${result.htmlReadability.spaRisk.confidence} confidence)` : "No"}${result.htmlReadability.spaRisk.signals.length > 0 ? ` — ${result.htmlReadability.spaRisk.signals.join("; ")}` : ""}`,
        "",
        "## 3. Structured & Machine-Readable Signals",
        `- **JSON-LD:** ${result.structuredSignals.jsonLd.blockCount} block(s), types: ${result.structuredSignals.jsonLd.types.length > 0 ? result.structuredSignals.jsonLd.types.join(", ") : "(none)"}${result.structuredSignals.jsonLd.invalidBlocks > 0 ? ` (${result.structuredSignals.jsonLd.invalidBlocks} invalid)` : ""}`,
        `- **/llms.txt:** ${result.structuredSignals.llmsTxt.exists ? `Found (HTTP ${result.structuredSignals.llmsTxt.status}, ${result.structuredSignals.llmsTxt.sizeBytes} bytes)` : result.structuredSignals.llmsTxt.isHtmlFallback ? "HTML fallback detected (not valid Markdown)" : `Missing (HTTP ${result.structuredSignals.llmsTxt.status || "N/A"})`}`,
        `- **/llms-full.txt:** ${result.structuredSignals.llmsFullTxt.exists ? `Found (HTTP ${result.structuredSignals.llmsFullTxt.status}, ${result.structuredSignals.llmsFullTxt.sizeBytes} bytes)` : `Missing (HTTP ${result.structuredSignals.llmsFullTxt.status || "N/A"})`}`,
        `- **Markdown Alternate Link:** ${result.structuredSignals.markdownAlternate.present ? result.structuredSignals.markdownAlternate.hrefs.join(", ") : "Not found"}`,
        `- **Canonical:** ${result.structuredSignals.canonical ?? "(missing)"}`,
        `- **Hreflang Entries:** ${result.structuredSignals.hreflang.length}`,
        "",
        "## 4. Top Fix Recommendations",
    ];
    if (result.topRecommendations.length === 0) {
        lines.push("- No critical GEO readiness issues detected on this page.");
    }
    else {
        for (const rec of result.topRecommendations) {
            lines.push(`- **[${rec.priority.toUpperCase()}] ${rec.area}:** ${rec.issue} *Fix:* ${rec.recommendation}`);
        }
    }
    lines.push("", `> ${result.reference.note}`, "", "## Structured Data (JSON)", "```json", JSON.stringify(result, null, 2), "```");
    return lines.join("\n");
}
