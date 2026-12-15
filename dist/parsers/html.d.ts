import type { HtmlExtractionResult, JsonLdSummary } from "../types.js";
export declare function decodeHtmlEntities(input: string): string;
export declare function parseTagAttributes(attrString: string): Record<string, string>;
export declare function extractJsonLd(htmlWithoutComments: string): JsonLdSummary;
export declare function extractHtmlSignals(html: string, baseUrl: string): HtmlExtractionResult;
