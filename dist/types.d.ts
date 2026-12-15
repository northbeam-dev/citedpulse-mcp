export interface SafeFetchResult {
    initialUrl: string;
    finalUrl: string;
    redirects: string[];
    status: number;
    ok: boolean;
    contentType: string;
    headers: Record<string, string>;
    body: string;
    sizeBytes: number;
}
export type BotCategory = "search" | "user-fetch" | "training";
export type BotAccessStatus = "allowed" | "blocked" | "unspecified";
export interface BotMatrixEntry {
    bot: string;
    owner: string;
    category: BotCategory;
    status: BotAccessStatus;
    matchedGroup: string | null;
    matchedRule: string | null;
}
export interface RobotsAuditResult {
    url: string;
    found: boolean;
    status: number;
    botMatrix: BotMatrixEntry[];
    summary: {
        allowed: number;
        blocked: number;
        unspecified: number;
        blockedBots: string[];
    };
}
export interface HreflangEntry {
    lang: string;
    href: string;
}
export interface JsonLdSummary {
    blockCount: number;
    types: string[];
    invalidBlocks: number;
    parseErrors: string[];
}
export interface SpaRiskAssessment {
    suspectedBlankCsrSpa: boolean;
    confidence: "high" | "medium" | "low";
    signals: string[];
}
export interface HtmlExtractionResult {
    title: string | null;
    titleLength: number;
    metaDescription: string | null;
    metaDescriptionLength: number;
    h1: {
        count: number;
        texts: string[];
    };
    canonical: string | null;
    hreflang: HreflangEntry[];
    markdownAlternate: {
        present: boolean;
        hrefs: string[];
    };
    jsonLd: JsonLdSummary;
    visibleText: string;
    textMetrics: {
        charCount: number;
        wordCount: number;
        first100Words: string;
    };
    spaRisk: SpaRiskAssessment;
}
export interface ResourceProbe {
    url: string;
    exists: boolean;
    status: number;
    contentType: string;
    sizeBytes: number;
    isHtmlFallback: boolean;
}
export interface Recommendation {
    priority: "high" | "medium" | "low";
    area: string;
    issue: string;
    recommendation: string;
}
export interface GeoReadinessResult {
    inputUrl: string;
    finalUrl: string;
    httpStatus: number;
    score: number;
    grade: "A" | "B" | "C" | "D" | "F";
    scoreBreakdown: {
        aiCrawlerAccess: {
            score: number;
            max: number;
        };
        staticHtmlReadability: {
            score: number;
            max: number;
        };
        structuredDataAndCanonical: {
            score: number;
            max: number;
        };
        machineReadableSignals: {
            score: number;
            max: number;
        };
    };
    robotsTxt: RobotsAuditResult;
    htmlReadability: {
        title: string | null;
        titleLength: number;
        metaDescription: string | null;
        metaDescriptionLength: number;
        h1: {
            count: number;
            texts: string[];
        };
        charCount: number;
        wordCount: number;
        spaRisk: SpaRiskAssessment;
    };
    structuredSignals: {
        jsonLd: JsonLdSummary;
        llmsTxt: ResourceProbe;
        llmsFullTxt: ResourceProbe;
        markdownAlternate: {
            present: boolean;
            hrefs: string[];
        };
        canonical: string | null;
        hreflang: HreflangEntry[];
    };
    topRecommendations: Recommendation[];
    reference: {
        url: string;
        note: string;
    };
}
export interface LlmsFileStats {
    url: string;
    exists: boolean;
    status: number;
    contentType: string;
    sizeBytes: number;
    lineCount: number;
    wordCount: number;
    estimatedTokens: number;
    isHtmlFallback: boolean;
}
export interface LlmsMarkdownLink {
    title: string;
    rawUrl: string;
    resolvedUrl: string | null;
    description: string | null;
    section: string | null;
}
export interface LlmsFormatValidation {
    hasH1: boolean;
    h1Title: string | null;
    hasBlockquoteSummary: boolean;
    blockquoteSummary: string | null;
    hasH2Sections: boolean;
    h2Sections: string[];
    totalLinks: number;
    linksWithDescription: number;
    invalidUrlCount: number;
    links: LlmsMarkdownLink[];
}
export interface LinkSampleCheck {
    url: string;
    method: "HEAD" | "GET" | "BLOCKED";
    ok: boolean;
    status: number | null;
    error: string | null;
}
export interface LlmsTxtAuditResult {
    inputDomain: string;
    origin: string;
    score: number;
    grade: "A" | "B" | "C" | "D" | "F";
    scoreBreakdown: {
        llmsTxtPresence: {
            score: number;
            max: number;
        };
        formatCompliance: {
            score: number;
            max: number;
        };
        llmsFullTxtPresence: {
            score: number;
            max: number;
        };
        linkHealth: {
            score: number;
            max: number;
        };
    };
    llmsTxt: LlmsFileStats;
    llmsFullTxt: LlmsFileStats;
    formatValidation: LlmsFormatValidation;
    linkSampling: {
        sampledCount: number;
        aliveCount: number;
        brokenCount: number;
        blockedBySsrfCount: number;
        failureRatePercent: number;
        results: LinkSampleCheck[];
    };
    recommendations: Recommendation[];
    reference: {
        url: string;
        note: string;
    };
}
export interface NgramEntry {
    phrase: string;
    count: number;
    densityPercent: number;
}
export interface TargetNgramObservation {
    phrase: string;
    order: number;
    count: number;
    rank: number | null;
    totalUniqueAtOrder: number;
    densityPercent: number;
}
export interface NgramAuditResult {
    inputUrl: string;
    finalUrl: string;
    httpStatus: number;
    targetKeyword: string;
    normalizedTargetKeyword: string;
    targetOrder: number;
    pageMetrics: {
        title: string | null;
        h1Texts: string[];
        totalWords: number;
        first100WordsExcerpt: string;
        wordCountBand: "thin (<600)" | "light (600-1199)" | "optimal (1200-1600)" | "long-form (>1600)";
    };
    targetAnalysis: {
        exactMatch: TargetNgramObservation;
        constituentBreakdown: {
            unigrams: TargetNgramObservation[];
            bigrams: TargetNgramObservation[];
            trigrams: TargetNgramObservation[];
        };
        placement: {
            inTitle: boolean;
            inH1: boolean;
            inFirst100Words: boolean;
        };
    };
    topNgrams: {
        unigrams: NgramEntry[];
        bigrams: NgramEntry[];
        trigrams: NgramEntry[];
    };
    recommendations: Recommendation[];
    reference: {
        url: string;
        note: string;
    };
}
