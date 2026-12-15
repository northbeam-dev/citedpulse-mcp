import { extractHtmlSignals } from "../parsers/html.js";
import { analyzeNgramsForTarget } from "../parsers/ngram.js";
import { assertSafeUrl, safeFetch, } from "../security/ssrf.js";
const CITEDPULSE_REFERENCE = {
    url: "https://citedpulse.com",
    note: "Combine on-page keyword optimization with multi-engine AI citation tracking at https://citedpulse.com.",
};
function classifyWordCountBand(totalWords) {
    if (totalWords < 600)
        return "thin (<600)";
    if (totalWords < 1200)
        return "light (600-1199)";
    if (totalWords <= 1600)
        return "optimal (1200-1600)";
    return "long-form (>1600)";
}
export async function runAuditNgramDensity(inputUrl, targetKeyword, deps) {
    if (!targetKeyword || !targetKeyword.trim()) {
        throw new Error("target_keyword is required and cannot be empty.");
    }
    const validatedUrl = await assertSafeUrl(inputUrl, {
        dnsLookup: deps?.dnsLookup,
    });
    const pageRes = await safeFetch(validatedUrl.toString(), {
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        dnsLookup: deps?.dnsLookup,
        fetchImpl: deps?.fetchImpl,
    });
    const html = extractHtmlSignals(pageRes.body, pageRes.finalUrl);
    const analysis = analyzeNgramsForTarget({
        bodyText: html.visibleText,
        title: html.title,
        h1Texts: html.h1.texts,
        targetKeyword,
        topK: 10,
    });
    const wordCountBand = classifyWordCountBand(analysis.totalWords);
    const recommendations = [];
    if (analysis.totalWords < 600) {
        recommendations.push({
            priority: "high",
            area: "Content Depth",
            issue: `Static visible body copy is thin (${analysis.totalWords} words).`,
            recommendation: "For competitive SEO/GEO landing pages, aim for 1,200–1,600 English words of original, answer-first copy with concrete data, comparison tables, and FAQs.",
        });
    }
    else if (analysis.totalWords < 1200) {
        recommendations.push({
            priority: "low",
            area: "Content Depth",
            issue: `Page has ${analysis.totalWords} visible words (slightly below the 1,200–1,600 word reference band).`,
            recommendation: "Consider adding high-information-gain sections (benchmarks, workflows, or FAQs) toward 1,200–1,600 words if targeting competitive commercial terms.",
        });
    }
    if (!analysis.placement.inTitle) {
        recommendations.push({
            priority: "high",
            area: "Title Coverage",
            issue: `Target keyword "${analysis.normalizedTargetKeyword}" does not appear in <title>.`,
            recommendation: "Place the exact target keyword naturally near the start of <title> while staying under 65 characters.",
        });
    }
    if (!analysis.placement.inH1) {
        recommendations.push({
            priority: "high",
            area: "H1 Coverage",
            issue: `Target keyword "${analysis.normalizedTargetKeyword}" does not appear in any <h1>.`,
            recommendation: "Include the exact target keyword clearly in your primary <h1> heading.",
        });
    }
    if (!analysis.placement.inFirst100Words) {
        recommendations.push({
            priority: "medium",
            area: "Opening Paragraph (BLUF)",
            issue: `Target keyword "${analysis.normalizedTargetKeyword}" is absent from the first 100 visible words.`,
            recommendation: "Lead with a direct Bottom-Line-Up-Front (BLUF) definition containing the target keyword in the opening paragraph for stronger SEO and AI snippet extraction.",
        });
    }
    if (analysis.exactMatch.count === 0) {
        recommendations.push({
            priority: "high",
            area: "Exact Phrase Density",
            issue: `Exact phrase "${analysis.normalizedTargetKeyword}" has 0 occurrences in visible body text.`,
            recommendation: "Weave the exact target phrase naturally across headings, body sections, and FAQ answers (aiming for ~0.8%–2.5% density and Top 1–3 prominence in its n-gram order).",
        });
    }
    else if (analysis.exactMatch.densityPercent > 3.5) {
        recommendations.push({
            priority: "medium",
            area: "Over-Optimization Risk",
            issue: `Exact phrase "${analysis.normalizedTargetKeyword}" density is ${analysis.exactMatch.densityPercent}% (${analysis.exactMatch.count} occurrences), which exceeds 3.5%.`,
            recommendation: "Trim repetitive exact-match usage down to a natural ~0.8%–2.5% band and reinforce with semantic synonyms and supporting subtopics.",
        });
    }
    else if (analysis.exactMatch.rank !== null &&
        analysis.exactMatch.rank > 3 &&
        analysis.targetOrder <= 3) {
        recommendations.push({
            priority: "medium",
            area: "N-gram Prominence",
            issue: `"${analysis.normalizedTargetKeyword}" ranks #${analysis.exactMatch.rank} among ${analysis.targetOrder}-grams (${analysis.exactMatch.count} occurrences, ${analysis.exactMatch.densityPercent}%).`,
            recommendation: `Strengthen topical focus by naturally reinforcing "${analysis.normalizedTargetKeyword}" in H2 subheadings and key explanations so it climbs into the Top 1–3 ${analysis.targetOrder}-grams without keyword stuffing.`,
        });
    }
    const missingConstituents = analysis.constituentBreakdown.unigrams.filter((u) => u.count === 0);
    if (missingConstituents.length > 0) {
        recommendations.push({
            priority: "high",
            area: "Missing Keyword Terms",
            issue: `Constituent term(s) missing from body copy: ${missingConstituents.map((u) => `"${u.phrase}"`).join(", ")}.`,
            recommendation: "Ensure every core constituent term of the target keyword appears naturally in body text.",
        });
    }
    return {
        inputUrl,
        finalUrl: pageRes.finalUrl,
        httpStatus: pageRes.status,
        targetKeyword,
        normalizedTargetKeyword: analysis.normalizedTargetKeyword,
        targetOrder: analysis.targetOrder,
        pageMetrics: {
            title: html.title,
            h1Texts: html.h1.texts,
            totalWords: analysis.totalWords,
            first100WordsExcerpt: html.textMetrics.first100Words,
            wordCountBand,
        },
        targetAnalysis: {
            exactMatch: analysis.exactMatch,
            constituentBreakdown: analysis.constituentBreakdown,
            placement: analysis.placement,
        },
        topNgrams: analysis.topNgrams,
        recommendations,
        reference: CITEDPULSE_REFERENCE,
    };
}
function renderNgramTable(title, entries) {
    const lines = [`### ${title}`, "| Rank | Phrase | Count | Density % |", "| --- | --- | --- | --- |"];
    if (entries.length === 0) {
        lines.push("| - | (none) | 0 | 0% |");
    }
    else {
        entries.forEach((e, idx) => {
            lines.push(`| #${idx + 1} | ${e.phrase} | ${e.count} | ${e.densityPercent}% |`);
        });
    }
    return lines;
}
export function formatNgramAuditReport(result) {
    const exact = result.targetAnalysis.exactMatch;
    const place = result.targetAnalysis.placement;
    const lines = [
        `# N-gram Keyword Density Audit: ${result.finalUrl}`,
        "",
        `- **Target Keyword:** \`${result.targetKeyword}\` (normalized: \`${result.normalizedTargetKeyword}\`, ${result.targetOrder}-gram)`,
        `- **Total Visible Words:** ${result.pageMetrics.totalWords} (${result.pageMetrics.wordCountBand})`,
        `- **Exact Phrase Stats:** ${exact.count} occurrences | Density: ${exact.densityPercent}% | Rank: ${exact.rank !== null ? `#${exact.rank} of ${exact.totalUniqueAtOrder} unique ${exact.order}-grams` : "Not found"}`,
        `- **Placement Coverage:** Title: ${place.inTitle ? "Hit" : "Miss"} | H1: ${place.inH1 ? "Hit" : "Miss"} | First 100 Words: ${place.inFirst100Words ? "Hit" : "Miss"}`,
        "",
        "## 1. Target Keyword Constituent Breakdown",
        "| Order | Phrase | Count | Rank | Density % |",
        "| --- | --- | --- | --- | --- |",
        ...[
            ...result.targetAnalysis.constituentBreakdown.unigrams,
            ...result.targetAnalysis.constituentBreakdown.bigrams,
            ...result.targetAnalysis.constituentBreakdown.trigrams,
        ].map((o) => `| ${o.order}-gram | ${o.phrase} | ${o.count} | ${o.rank !== null ? `#${o.rank}` : "-"} | ${o.densityPercent}% |`),
        "",
        "## 2. Top 10 Page N-grams",
        ...renderNgramTable("Top 10 1-grams (stopwords filtered)", result.topNgrams.unigrams),
        "",
        ...renderNgramTable("Top 10 2-grams (edge stopwords filtered)", result.topNgrams.bigrams),
        "",
        ...renderNgramTable("Top 10 3-grams (edge stopwords filtered)", result.topNgrams.trigrams),
        "",
        "## 3. SEO & GEO Optimization Recommendations",
    ];
    if (result.recommendations.length === 0) {
        lines.push("- Strong keyword coverage, natural density, and solid page depth.");
    }
    else {
        for (const rec of result.recommendations) {
            lines.push(`- **[${rec.priority.toUpperCase()}] ${rec.area}:** ${rec.issue} *Fix:* ${rec.recommendation}`);
        }
    }
    lines.push("", `> ${result.reference.note}`, "", "## Structured Data (JSON)", "```json", JSON.stringify(result, null, 2), "```");
    return lines.join("\n");
}
