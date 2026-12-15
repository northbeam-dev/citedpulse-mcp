import type { LlmsFileStats, LlmsFormatValidation } from "../types.js";
export declare function isLikelyHtmlFallback(contentType: string, body: string): boolean;
export declare function estimateTokens(text: string): number;
export declare function buildLlmsFileStats(params: {
    url: string;
    status: number;
    ok: boolean;
    contentType: string;
    body: string;
    sizeBytes: number;
}): LlmsFileStats;
export declare function validateLlmsTxtFormat(content: string, origin: string): LlmsFormatValidation;
