import type { NgramEntry, TargetNgramObservation } from "../types.js";
export declare const ENGLISH_STOPWORDS: Set<string>;
export declare function tokenizeText(text: string): string[];
export declare function isStopword(token: string): boolean;
export declare function buildRankedNgrams(tokens: string[], order: number, options?: {
    preservePhrases?: Set<string>;
    filterStopwords?: boolean;
}): {
    ranked: NgramEntry[];
    indexByPhrase: Map<string, {
        rank: number;
        entry: NgramEntry;
    }>;
};
export declare function containsTokenSequence(haystack: string[], needle: string[]): boolean;
export declare function extractTargetSubphrases(targetTokens: string[], order: number): string[];
export declare function analyzeNgramsForTarget(params: {
    bodyText: string;
    title: string | null;
    h1Texts: string[];
    targetKeyword: string;
    topK?: number;
}): {
    totalWords: number;
    normalizedTargetKeyword: string;
    targetOrder: number;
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
    topNgrams: {
        unigrams: NgramEntry[];
        bigrams: NgramEntry[];
        trigrams: NgramEntry[];
    };
};
