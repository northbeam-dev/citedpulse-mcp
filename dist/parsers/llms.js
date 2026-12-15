export function isLikelyHtmlFallback(contentType, body) {
    const ct = contentType.toLowerCase();
    if (ct.includes("text/html") || ct.includes("application/xhtml+xml")) {
        return true;
    }
    const head = body.trimStart().slice(0, 200).toLowerCase();
    if (head.startsWith("<!doctype html") ||
        head.startsWith("<html") ||
        head.startsWith("<head") ||
        head.startsWith("<!--") && head.includes("<html")) {
        return true;
    }
    return false;
}
export function estimateTokens(text) {
    if (!text)
        return 0;
    return Math.ceil(text.length / 4);
}
export function buildLlmsFileStats(params) {
    const isHtmlFallback = params.ok && isLikelyHtmlFallback(params.contentType, params.body);
    const exists = params.ok && !isHtmlFallback && params.body.trim().length > 0;
    const cleaned = exists ? params.body.replace(/^\uFEFF/, "") : "";
    const lines = cleaned ? cleaned.split(/\r?\n/) : [];
    const words = cleaned ? cleaned.trim().split(/\s+/).filter(Boolean) : [];
    return {
        url: params.url,
        exists,
        status: params.status,
        contentType: params.contentType,
        sizeBytes: params.sizeBytes,
        lineCount: lines.length,
        wordCount: words.length,
        estimatedTokens: estimateTokens(cleaned),
        isHtmlFallback,
    };
}
export function validateLlmsTxtFormat(content, origin) {
    const normalized = content.replace(/^\uFEFF/, "");
    const lines = normalized.split(/\r?\n/);
    let h1Title = null;
    const blockquoteLines = [];
    const h2Sections = [];
    const links = [];
    let invalidUrlCount = 0;
    let currentSection = null;
    let seenH1 = false;
    let inTopBlockquote = false;
    const listLinkRegex = /^\s*[-*+]\s+\[([^\]]+)\]\(([^)\s]+)\)(?:\s*[:—–-]\s*(.+))?\s*$/;
    for (const line of lines) {
        const trimmed = line.trim();
        if (!seenH1) {
            const h1Match = /^#\s+(.+)$/.exec(trimmed);
            if (h1Match) {
                h1Title = h1Match[1].trim();
                seenH1 = true;
                continue;
            }
        }
        const h2Match = /^##\s+(.+)$/.exec(trimmed);
        if (h2Match) {
            currentSection = h2Match[1].trim();
            h2Sections.push(currentSection);
            inTopBlockquote = false;
            continue;
        }
        if (trimmed.startsWith(">")) {
            const quoteText = trimmed.replace(/^>\s?/, "").trim();
            if (quoteText && (blockquoteLines.length === 0 || inTopBlockquote)) {
                blockquoteLines.push(quoteText);
                inTopBlockquote = true;
            }
            continue;
        }
        else if (trimmed !== "") {
            inTopBlockquote = false;
        }
        const linkMatch = listLinkRegex.exec(line);
        if (linkMatch) {
            const title = linkMatch[1].trim();
            const rawUrl = linkMatch[2].trim();
            const description = linkMatch[3] ? linkMatch[3].trim() : null;
            let resolvedUrl = null;
            try {
                const parsed = new URL(rawUrl, origin);
                if (parsed.protocol === "http:" || parsed.protocol === "https:") {
                    resolvedUrl = parsed.toString();
                }
                else {
                    invalidUrlCount++;
                }
            }
            catch {
                invalidUrlCount++;
            }
            links.push({
                title,
                rawUrl,
                resolvedUrl,
                description,
                section: currentSection,
            });
        }
    }
    const blockquoteSummary = blockquoteLines.length > 0 ? blockquoteLines.join(" ") : null;
    return {
        hasH1: h1Title !== null,
        h1Title,
        hasBlockquoteSummary: blockquoteSummary !== null,
        blockquoteSummary,
        hasH2Sections: h2Sections.length > 0,
        h2Sections,
        totalLinks: links.length,
        linksWithDescription: links.filter((l) => Boolean(l.description)).length,
        invalidUrlCount,
        links,
    };
}
