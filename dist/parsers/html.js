const NAMED_ENTITIES = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    ndash: "-",
    mdash: "—",
    hellip: "...",
    copy: "©",
    reg: "®",
    trade: "™",
    laquo: "«",
    raquo: "»",
    lsquo: "'",
    rsquo: "'",
    ldquo: '"',
    rdquo: '"',
    bull: "•",
    middot: "·",
};
export function decodeHtmlEntities(input) {
    return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity) => {
        if (entity.startsWith("#x") || entity.startsWith("#X")) {
            const codePoint = parseInt(entity.slice(2), 16);
            if (Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
                return String.fromCodePoint(codePoint);
            }
            return full;
        }
        if (entity.startsWith("#")) {
            const codePoint = parseInt(entity.slice(1), 10);
            if (Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff) {
                return String.fromCodePoint(codePoint);
            }
            return full;
        }
        const mapped = NAMED_ENTITIES[entity.toLowerCase()];
        return mapped !== undefined ? mapped : full;
    });
}
function collapseWhitespace(text) {
    return text.replace(/\s+/g, " ").trim();
}
export function parseTagAttributes(attrString) {
    const attrs = {};
    const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let match;
    while ((match = attrRegex.exec(attrString)) !== null) {
        const key = match[1].toLowerCase();
        const rawVal = match[2] ?? match[3] ?? match[4] ?? "";
        attrs[key] = decodeHtmlEntities(rawVal).trim();
    }
    return attrs;
}
function resolveMaybeUrl(href, baseUrl) {
    try {
        return new URL(href, baseUrl).toString();
    }
    catch {
        return href;
    }
}
function collectJsonLdTypes(node, types) {
    if (!node || typeof node !== "object")
        return;
    if (Array.isArray(node)) {
        for (const item of node) {
            collectJsonLdTypes(item, types);
        }
        return;
    }
    const record = node;
    const typeValue = record["@type"];
    if (typeof typeValue === "string" && typeValue.trim()) {
        types.add(typeValue.trim());
    }
    else if (Array.isArray(typeValue)) {
        for (const t of typeValue) {
            if (typeof t === "string" && t.trim()) {
                types.add(t.trim());
            }
        }
    }
    if (record["@graph"] !== undefined) {
        collectJsonLdTypes(record["@graph"], types);
    }
    // Also scan nested objects (e.g. publisher, mainEntity, author, itemListElement)
    for (const [key, value] of Object.entries(record)) {
        if (key === "@type" || key === "@graph" || key === "@context")
            continue;
        if (value && typeof value === "object") {
            collectJsonLdTypes(value, types);
        }
    }
}
export function extractJsonLd(htmlWithoutComments) {
    const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    const types = new Set();
    const parseErrors = [];
    let blockCount = 0;
    let invalidBlocks = 0;
    let match;
    while ((match = scriptRegex.exec(htmlWithoutComments)) !== null) {
        const attrs = parseTagAttributes(match[1]);
        const typeAttr = (attrs["type"] ?? "").toLowerCase();
        if (!typeAttr.startsWith("application/ld+json"))
            continue;
        blockCount++;
        const rawJson = match[2].trim();
        if (!rawJson) {
            invalidBlocks++;
            parseErrors.push(`JSON-LD block #${blockCount} is empty.`);
            continue;
        }
        try {
            const parsed = JSON.parse(rawJson);
            collectJsonLdTypes(parsed, types);
        }
        catch (err) {
            invalidBlocks++;
            const msg = err instanceof Error ? err.message : String(err);
            parseErrors.push(`JSON-LD block #${blockCount} invalid JSON: ${msg}`);
        }
    }
    return {
        blockCount,
        types: Array.from(types),
        invalidBlocks,
        parseErrors,
    };
}
function stripTagsToText(fragment) {
    const withSpaces = fragment
        .replace(/<(?:br|hr)\s*\/?>/gi, " ")
        .replace(/<\/(?:p|div|section|article|main|header|footer|nav|aside|li|ul|ol|h[1-6]|tr|td|th|blockquote|pre|dt|dd|figure|figcaption)>/gi, " ")
        .replace(/<[^>]+>/g, " ");
    return collapseWhitespace(decodeHtmlEntities(withSpaces));
}
function detectSpaRisk(htmlWithoutComments, wordCount) {
    const signals = [];
    // Check common SPA root containers and whether they are empty
    const spaRootRegex = /<div\b[^>]*\bid\s*=\s*(?:"(root|app|__next|__nuxt)"|'(root|app|__next|__nuxt)'|(root|app|__next|__nuxt))[^>]*>([\s\S]*?)<\/div>/gi;
    let hasEmptySpaRoot = false;
    let hasSpaRoot = false;
    let rootMatch;
    while ((rootMatch = spaRootRegex.exec(htmlWithoutComments)) !== null) {
        const id = rootMatch[1] ?? rootMatch[2] ?? rootMatch[3] ?? "root";
        const inner = stripTagsToText(rootMatch[4]);
        hasSpaRoot = true;
        if (inner.length < 30) {
            hasEmptySpaRoot = true;
            signals.push(`Empty or near-empty SPA mount container (#${id}, ${inner.length} chars)`);
        }
    }
    // Check <noscript> JavaScript requirement notice
    const noscriptRegex = /<noscript\b[^>]*>([\s\S]*?)<\/noscript>/gi;
    let hasJsRequiredNoscript = false;
    let nsMatch;
    while ((nsMatch = noscriptRegex.exec(htmlWithoutComments)) !== null) {
        const nsText = stripTagsToText(nsMatch[1]).toLowerCase();
        if (nsText.includes("enable javascript") ||
            nsText.includes("javascript is required") ||
            nsText.includes("requires javascript") ||
            nsText.includes("turn on javascript")) {
            hasJsRequiredNoscript = true;
            signals.push("Page contains <noscript> warning requiring JavaScript");
            break;
        }
    }
    // Check module / bundler script signals
    const scriptTagRegex = /<script\b([^>]*)>/gi;
    let scriptCount = 0;
    let hasModuleOrBundleScript = false;
    let sMatch;
    while ((sMatch = scriptTagRegex.exec(htmlWithoutComments)) !== null) {
        const attrs = parseTagAttributes(sMatch[1]);
        const type = (attrs["type"] ?? "").toLowerCase();
        const src = (attrs["src"] ?? "").toLowerCase();
        if (type.startsWith("application/ld+json"))
            continue;
        scriptCount++;
        if (type === "module" ||
            src.includes("/assets/") ||
            src.includes("/_next/static/") ||
            src.includes("bundle") ||
            src.includes("chunk") ||
            src.includes("main.") ||
            src.includes("app.")) {
            hasModuleOrBundleScript = true;
        }
    }
    if (hasModuleOrBundleScript && wordCount < 80) {
        signals.push(`Detected JS application bundle scripts (${scriptCount} non-JSON-LD script tags)`);
    }
    if (wordCount < 40) {
        signals.push(`Very low static visible word count without JS (${wordCount} words)`);
    }
    else if (wordCount < 100) {
        signals.push(`Low static visible word count without JS (${wordCount} words)`);
    }
    if (wordCount < 40 && (hasEmptySpaRoot || hasJsRequiredNoscript)) {
        return {
            suspectedBlankCsrSpa: true,
            confidence: "high",
            signals,
        };
    }
    if ((wordCount < 80 && hasEmptySpaRoot && hasModuleOrBundleScript) ||
        (wordCount < 25 && hasModuleOrBundleScript) ||
        (wordCount < 50 && hasSpaRoot && hasJsRequiredNoscript)) {
        return {
            suspectedBlankCsrSpa: true,
            confidence: "medium",
            signals,
        };
    }
    return {
        suspectedBlankCsrSpa: false,
        confidence: "low",
        signals,
    };
}
export function extractHtmlSignals(html, baseUrl) {
    const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "");
    // Title
    const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(withoutComments);
    const title = titleMatch ? collapseWhitespace(decodeHtmlEntities(titleMatch[1])) : null;
    // Meta description
    let metaDescription = null;
    const metaRegex = /<meta\b([^>]*)\/?>/gi;
    let metaMatch;
    while ((metaMatch = metaRegex.exec(withoutComments)) !== null) {
        const attrs = parseTagAttributes(metaMatch[1]);
        if ((attrs["name"] ?? "").toLowerCase() === "description" && attrs["content"] !== undefined) {
            metaDescription = collapseWhitespace(attrs["content"]);
            break;
        }
    }
    // Link tags: canonical, hreflang, markdown alternate
    let canonical = null;
    const hreflang = [];
    const markdownHrefs = [];
    const linkRegex = /<link\b([^>]*)\/?>/gi;
    let linkMatch;
    while ((linkMatch = linkRegex.exec(withoutComments)) !== null) {
        const attrs = parseTagAttributes(linkMatch[1]);
        const relTokens = (attrs["rel"] ?? "")
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean);
        const href = attrs["href"];
        if (!href)
            continue;
        if (relTokens.includes("canonical") && !canonical) {
            canonical = resolveMaybeUrl(href, baseUrl);
        }
        if (relTokens.includes("alternate")) {
            if (attrs["hreflang"]) {
                hreflang.push({
                    lang: attrs["hreflang"],
                    href: resolveMaybeUrl(href, baseUrl),
                });
            }
            const type = (attrs["type"] ?? "").toLowerCase();
            if (type.startsWith("text/markdown") || type.startsWith("text/x-markdown")) {
                markdownHrefs.push(resolveMaybeUrl(href, baseUrl));
            }
        }
    }
    // JSON-LD (must run before stripping scripts)
    const jsonLd = extractJsonLd(withoutComments);
    // Extract body (or strip head) for visible content and H1s
    const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(withoutComments);
    const bodyContent = bodyMatch
        ? bodyMatch[1]
        : withoutComments.replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, "");
    // Strip non-visible containers
    const strippedBody = bodyContent
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
        .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
        .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
        .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, " ")
        .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, " ");
    // H1 tags
    const h1Texts = [];
    const h1Regex = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
    let h1Match;
    while ((h1Match = h1Regex.exec(strippedBody)) !== null) {
        const text = stripTagsToText(h1Match[1]);
        if (text) {
            h1Texts.push(text);
        }
    }
    const visibleText = stripTagsToText(strippedBody);
    const words = visibleText ? visibleText.split(/\s+/).filter(Boolean) : [];
    const wordCount = words.length;
    const first100Words = words.slice(0, 100).join(" ");
    const spaRisk = detectSpaRisk(withoutComments, wordCount);
    return {
        title: title || null,
        titleLength: title ? title.length : 0,
        metaDescription: metaDescription || null,
        metaDescriptionLength: metaDescription ? metaDescription.length : 0,
        h1: {
            count: h1Texts.length,
            texts: h1Texts,
        },
        canonical,
        hreflang,
        markdownAlternate: {
            present: markdownHrefs.length > 0,
            hrefs: markdownHrefs,
        },
        jsonLd,
        visibleText,
        textMetrics: {
            charCount: visibleText.length,
            wordCount,
            first100Words,
        },
        spaRisk,
    };
}
