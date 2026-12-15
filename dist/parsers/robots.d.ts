import type { BotAccessStatus, BotCategory, RobotsAuditResult } from "../types.js";
export interface TrackedBot {
    bot: string;
    owner: string;
    category: BotCategory;
}
export declare const TRACKED_AI_BOTS: TrackedBot[];
export interface RobotsRule {
    directive: "allow" | "disallow";
    pattern: string;
}
export interface ParsedRobotsTxt {
    groups: Map<string, RobotsRule[]>;
}
export declare function parseRobotsTxt(content: string): ParsedRobotsTxt;
export declare function evaluateBotAccess(parsed: ParsedRobotsTxt, botName: string, targetPath: string): {
    status: BotAccessStatus;
    matchedGroup: string | null;
    matchedRule: string | null;
};
export declare function auditRobotsTxt(params: {
    robotsUrl: string;
    found: boolean;
    status: number;
    content: string;
    targetPath: string;
}): RobotsAuditResult;
