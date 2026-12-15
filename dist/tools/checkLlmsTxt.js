import { buildLlmsFileStats, validateLlmsTxtFormat, } from "../parsers/llms.js";
import { assertSafeUrl, normalizeDomainToOrigin, safeFetch, SsrfError, } from "../security/ssrf.js";
const DEFAULT_MAX_LINK_SAMPLES = 8;
const DEFAULT_LINK_CONCURRENCY = 3;
const CITEDPULSE_REFERENCE = {
    url: "https://citedpulse.com",
    note: "For full-site GEO readiness and multi-engine AI citation tracking, see https://citedpulse.com.",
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
async function fetchLlmsFile(url, deps) {
    try {
        const res = await safeFetch(url, {
            timeoutMs: 10_000,
            maxBytes: 2 * 1024 * 1024,
            accept: "text/markdown,text/plain;q=0.9,*/*;q=0.8",
            dnsLookup: deps?.dnsLookup,
            fetchImpl: deps?.fetchImpl,
        });
        const stats = buildLlmsFileStats({
            url: res.finalUrl,
            status: res.status,
            ok: res.ok,
            contentType: res.contentType,
            body: res.body,
            sizeBytes: res.sizeBytes,
        });
        return { stats, body: stats.exists ? res.body : "" };
    }
    catch (err) {
        if (err instanceof SsrfError) {
            throw err;
        }
        return {
            stats: {
                url,
                exists: false,
                status: 0,
                contentType: "",
                sizeBytes: 0,
                lineCount: 0,
                wordCount: 0,
                estimatedTokens: 0,
                isHtmlFallback: false,
            },
            body: "",
        };
    }
}
async function checkSingleLink(url, deps) {
    // Attempt HEAD first; fall back to GET if HEAD is disallowed/blocked or errors out
    try {
        const headRes = await safeFetch(url, {
            method: "HEAD",
            timeoutMs: 6_000,
            maxRedirects: 5,
            dnsLookup: deps?.dnsLookup,
            fetchImpl: deps?.fetchImpl,
        });
        if (headRes.status >= 200 && headRes.status < 400) {
            return {
                url,
                method: "HEAD",
                ok: true,
                status: headRes.status,
                error: null,
            };
        }
        const shouldFallbackToGet = headRes.status === 405 ||
            headRes.status === 501 ||
            headRes.status === 403 ||
            headRes.status === 400;
        if (!shouldFallbackToGet) {
            return {
                url,
                method: "HEAD",
                ok: false,
                status: headRes.status,
                error: `HTTP ${headRes.status}`,
            };
        }
    }
    catch (err) {
        if (err instanceof SsrfError) {
            return {
                url,
                method: "BLOCKED",
                ok: false,
                status: null,
                error: err.message,
            };
        }
        // Fall through to GET fallback
    }
    try {
        const getRes = await safeFetch(url, {
            method: "GET",
            timeoutMs: 6_000,
            maxRedirects: 5,
            maxBytes: 512 * 1024,
            dnsLookup: deps?.dnsLookup,
            fetchImpl: deps?.fetchImpl,
        });
        const ok = getRes.status >= 200 && getRes.status < 400;
        return {
            url,
            method: "GET",
            ok,
            status: getRes.status,
            error: ok ? null : `HTTP ${getRes.status}`,
        };
    }
    catch (err) {
        if (err instanceof SsrfError) {
            return {
                url,
                method: "BLOCKED",
                ok: false,
                status: null,
                error: err.message,
            };
        }
        const message = err instanceof Error ? err.message : String(err);
        return {
            url,
            method: "GET",
            ok: false,
            status: null,
            error: message,
        };
    }
}
async function runWithConcurrency(items, limit, worker) {
    const results = new Array(items.length);
    let nextIndex = 0;
    async function next() {
        while (nextIndex < items.length) {
            const current = nextIndex++;
            results[current] = await worker(items[current]);
        }
    }
    const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
    await Promise.all(workers);
    return results;
}
export async function runCheckLlmsTxt(inputDomain, deps) {
    const origin = normalizeDomainToOrigin(inputDomain);
    await assertSafeUrl(origin, { dnsLookup: deps?.dnsLookup });
    const [llmsFetch, llmsFullFetch] = await Promise.all([
        fetchLlmsFile(`${origin}/llms.txt`, deps),
        fetchLlmsFile(`${origin}/llms-full.txt`, deps),
    ]);
    const formatValidation = llmsFetch.stats.exists
        ? validateLlmsTxtFormat(llmsFetch.body, origin)
        : {
            hasH1: false,
            h1Title: null,
            hasBlockquoteSummary: false,
            blockquoteSummary: null,
            hasH2Sections: false,
            h2Sections: [],
            totalLinks: 0,
            linksWithDescription: 0,
            invalidUrlCount: 0,
            links: [],
        };
    const maxSamples = deps?.maxLinkSamples ?? DEFAULT_MAX_LINK_SAMPLES;
    const concurrency = deps?.linkConcurrency ?? DEFAULT_LINK_CONCURRENCY;
    const uniqueSampleUrls = [];
    const seenUrls = new Set();
    for (const link of formatValidation.links) {
        if (!link.resolvedUrl)
            continue;
        if (seenUrls.has(link.resolvedUrl))
            continue;
        seenUrls.add(link.resolvedUrl);
        uniqueSampleUrls.push(link.resolvedUrl);
        if (uniqueSampleUrls.length >= maxSamples)
            break;
    }
    const sampleResults = uniqueSampleUrls.length > 0
        ? await runWithConcurrency(uniqueSampleUrls, concurrency, (url) => checkSingleLink(url, deps))
        : [];
    const aliveCount = sampleResults.filter((r) => r.ok).length;
    const blockedBySsrfCount = sampleResults.filter((r) => r.method === "BLOCKED").length;
    const brokenCount = sampleResults.length - aliveCount;
    const failureRatePercent = sampleResults.length > 0
        ? Number(((brokenCount / sampleResults.length) * 100).toFixed(1))
        : 0;
    // Score (0-100)
    const llmsTxtPresenceScore = llmsFetch.stats.exists ? 30 : 0;
    let formatScore = 0;
    if (llmsFetch.stats.exists) {
        if (formatValidation.hasH1)
            formatScore += 12;
        if (formatValidation.hasBlockquoteSummary)
            formatScore += 11;
        if (formatValidation.hasH2Sections)
            formatScore += 12;
        if (formatValidation.totalLinks > 0) {
            formatScore += 5;
            const describedRatio = formatValidation.linksWithDescription / formatValidation.totalLinks;
            if (describedRatio >= 0.5 && formatValidation.invalidUrlCount === 0) {
                formatScore += 5;
            }
            else if (describedRatio > 0) {
                formatScore += 2;
            }
        }
    }
    const llmsFullTxtPresenceScore = llmsFullFetch.stats.exists ? 10 : 0;
    const linkHealthScore = sampleResults.length > 0
        ? Math.round((aliveCount / sampleResults.length) * 15)
        : 0;
    const score = llmsTxtPresenceScore +
        formatScore +
        llmsFullTxtPresenceScore +
        linkHealthScore;
    // Recommendations
    const recommendations = [];
    if (!llmsFetch.stats.exists) {
        recommendations.push({
            priority: "high",
            area: "/llms.txt Presence",
            issue: llmsFetch.stats.isHtmlFallback
                ? "/llms.txt returned an HTML fallback document instead of Markdown."
                : `/llms.txt was not found at ${origin}/llms.txt (HTTP ${llmsFetch.stats.status || "N/A"}).`,
            recommendation: "Serve a plain UTF-8 Markdown file (Content-Type: text/plain or text/markdown) at /llms.txt following the llmstxt.org specification.",
        });
    }
    else {
        if (!formatValidation.hasH1) {
            recommendations.push({
                priority: "high",
                area: "Format (H1)",
                issue: "Missing top-level H1 heading (# Brand or Project Name).",
                recommendation: "Start /llms.txt with a single `# Project Name` heading per the llmstxt.org standard.",
            });
        }
        if (!formatValidation.hasBlockquoteSummary) {
            recommendations.push({
                priority: "medium",
                area: "Format (Blockquote Summary)",
                issue: "Missing `> ...` blockquote summary beneath the H1 title.",
                recommendation: "Add a concise 1–2 sentence blockquote (`> ...`) explaining what the site does, who it is for, and its key facts.",
            });
        }
        if (!formatValidation.hasH2Sections) {
            recommendations.push({
                priority: "medium",
                area: "Format (H2 Sections)",
                issue: "No `## Section` headings found.",
                recommendation: "Group curated links under clear `##` sections (e.g., `## Core Tools`, `## Documentation`, `## Comparisons`).",
            });
        }
        if (formatValidation.totalLinks === 0) {
            recommendations.push({
                priority: "high",
                area: "Curated Links",
                issue: "No Markdown list link entries (`- [Title](URL): description`) found.",
                recommendation: "List your most authoritative pages as `- [Title](https://...): concise description` items so AI agents know where to read deeper.",
            });
        }
        else if (formatValidation.linksWithDescription < formatValidation.totalLinks) {
            recommendations.push({
                priority: "low",
                area: "Link Descriptions",
                issue: `${formatValidation.totalLinks - formatValidation.linksWithDescription} of ${formatValidation.totalLinks} links lack inline descriptions.`,
                recommendation: "Append `: short factual description` after each link so LLMs can choose the right URL without blind fetching.",
            });
        }
    }
    if (brokenCount > 0) {
        recommendations.push({
            priority: "high",
            area: "Link Health",
            issue: `${brokenCount} of ${sampleResults.length} sampled links in /llms.txt failed (${failureRatePercent}% failure rate).`,
            recommendation: "Fix or remove broken/non-public URLs listed in /llms.txt so AI crawlers do not hit dead ends.",
        });
    }
    if (!llmsFullFetch.stats.exists) {
        recommendations.push({
            priority: "low",
            area: "/llms-full.txt",
            issue: "/llms-full.txt is not available.",
            recommendation: "Publish /llms-full.txt combining your key docs and FAQs into one clean Markdown corpus for single-fetch ingestion.",
        });
    }
    return {
        inputDomain,
        origin,
        score,
        grade: toGrade(score),
        scoreBreakdown: {
            llmsTxtPresence: { score: llmsTxtPresenceScore, max: 30 },
            formatCompliance: { score: formatScore, max: 45 },
            llmsFullTxtPresence: { score: llmsFullTxtPresenceScore, max: 10 },
            linkHealth: { score: linkHealthScore, max: 15 },
        },
        llmsTxt: llmsFetch.stats,
        llmsFullTxt: llmsFullFetch.stats,
        formatValidation: {
            ...formatValidation,
            links: formatValidation.links.slice(0, 30),
        },
        linkSampling: {
            sampledCount: sampleResults.length,
            aliveCount,
            brokenCount,
            blockedBySsrfCount,
            failureRatePercent,
            results: sampleResults,
        },
        recommendations,
        reference: CITEDPULSE_REFERENCE,
    };
}
export function formatLlmsTxtReport(result) {
    const lines = [
        `# llms.txt Validation Report: ${result.origin}`,
        "",
        `- **Score:** ${result.score}/100 (Grade ${result.grade})`,
        `- **Breakdown:** /llms.txt Presence ${result.scoreBreakdown.llmsTxtPresence.score}/30 | Format Compliance ${result.scoreBreakdown.formatCompliance.score}/45 | /llms-full.txt ${result.scoreBreakdown.llmsFullTxtPresence.score}/10 | Link Health ${result.scoreBreakdown.linkHealth.score}/15`,
        "",
        "## 1. File Metrics",
        "| File | Exists | HTTP | Content-Type | Size (bytes) | Lines | Est. Tokens |",
        "| --- | --- | --- | --- | --- | --- | --- |",
        `| /llms.txt | ${result.llmsTxt.exists ? "Yes" : result.llmsTxt.isHtmlFallback ? "No (HTML fallback)" : "No"} | ${result.llmsTxt.status || "N/A"} | ${result.llmsTxt.contentType || "-"} | ${result.llmsTxt.sizeBytes} | ${result.llmsTxt.lineCount} | ${result.llmsTxt.estimatedTokens} |`,
        `| /llms-full.txt | ${result.llmsFullTxt.exists ? "Yes" : result.llmsFullTxt.isHtmlFallback ? "No (HTML fallback)" : "No"} | ${result.llmsFullTxt.status || "N/A"} | ${result.llmsFullTxt.contentType || "-"} | ${result.llmsFullTxt.sizeBytes} | ${result.llmsFullTxt.lineCount} | ${result.llmsFullTxt.estimatedTokens} |`,
        "",
        "## 2. llmstxt.org Format Compliance",
        `- **H1 Title:** ${result.formatValidation.hasH1 ? `Yes ("${result.formatValidation.h1Title}")` : "Missing"}`,
        `- **Blockquote Summary:** ${result.formatValidation.hasBlockquoteSummary ? `Yes ("${result.formatValidation.blockquoteSummary}")` : "Missing"}`,
        `- **H2 Sections (${result.formatValidation.h2Sections.length}):** ${result.formatValidation.h2Sections.length > 0 ? result.formatValidation.h2Sections.join(", ") : "(none)"}`,
        `- **Markdown Links:** ${result.formatValidation.totalLinks} total (${result.formatValidation.linksWithDescription} with descriptions, ${result.formatValidation.invalidUrlCount} invalid URLs)`,
        "",
        "## 3. Sampled Link Liveness",
        `- **Checked:** ${result.linkSampling.sampledCount} | **Alive:** ${result.linkSampling.aliveCount} | **Broken:** ${result.linkSampling.brokenCount} | **Failure Rate:** ${result.linkSampling.failureRatePercent}%`,
    ];
    if (result.linkSampling.results.length > 0) {
        lines.push("", "| URL | Method | Status | OK | Note |", "| --- | --- | --- | --- | --- |");
        for (const r of result.linkSampling.results) {
            lines.push(`| ${r.url} | ${r.method} | ${r.status ?? "-"} | ${r.ok ? "Yes" : "No"} | ${r.error ?? "-"} |`);
        }
    }
    lines.push("", "## 4. Recommendations");
    if (result.recommendations.length === 0) {
        lines.push("- `/llms.txt` meets llmstxt.org formatting and link health standards.");
    }
    else {
        for (const rec of result.recommendations) {
            lines.push(`- **[${rec.priority.toUpperCase()}] ${rec.area}:** ${rec.issue} *Fix:* ${rec.recommendation}`);
        }
    }
    lines.push("", `> ${result.reference.note}`, "", "## Structured Data (JSON)", "```json", JSON.stringify(result, null, 2), "```");
    return lines.join("\n");
}
