import type { BotAccessStatus, BotCategory, BotMatrixEntry, RobotsAuditResult } from "../types.js";

export interface TrackedBot {
  bot: string;
  owner: string;
  category: BotCategory;
}

export const TRACKED_AI_BOTS: TrackedBot[] = [
  { bot: "GPTBot", owner: "OpenAI", category: "training" },
  { bot: "OAI-SearchBot", owner: "OpenAI", category: "search" },
  { bot: "ChatGPT-User", owner: "OpenAI", category: "user-fetch" },
  { bot: "PerplexityBot", owner: "Perplexity", category: "search" },
  { bot: "Perplexity-User", owner: "Perplexity", category: "user-fetch" },
  { bot: "ClaudeBot", owner: "Anthropic", category: "training" },
  { bot: "Claude-SearchBot", owner: "Anthropic", category: "search" },
  { bot: "Claude-User", owner: "Anthropic", category: "user-fetch" },
  { bot: "CCBot", owner: "Common Crawl", category: "training" },
  { bot: "Google-Extended", owner: "Google", category: "training" },
];

export interface RobotsRule {
  directive: "allow" | "disallow";
  pattern: string;
}

export interface ParsedRobotsTxt {
  groups: Map<string, RobotsRule[]>;
}

export function parseRobotsTxt(content: string): ParsedRobotsTxt {
  const groups = new Map<string, RobotsRule[]>();
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);

  let currentAgents: string[] = [];
  let seenRuleInBlock = false;

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf("#");
    const line = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!line) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === "user-agent") {
      if (!value) continue;
      if (seenRuleInBlock) {
        currentAgents = [];
        seenRuleInBlock = false;
      }
      const agentKey = value.toLowerCase();
      currentAgents.push(agentKey);
      if (!groups.has(agentKey)) {
        groups.set(agentKey, []);
      }
      continue;
    }

    if (field === "allow" || field === "disallow") {
      if (currentAgents.length === 0) continue;
      seenRuleInBlock = true;
      const rule: RobotsRule = {
        directive: field,
        pattern: value,
      };
      for (const agent of currentAgents) {
        const list = groups.get(agent);
        if (list) {
          list.push(rule);
        }
      }
    }
  }

  return { groups };
}

function escapeRegexChar(ch: string): string {
  return ch.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function patternMatchesPath(pattern: string, targetPath: string): boolean {
  if (pattern === "") return false;

  let anchoredEnd = false;
  let core = pattern;
  if (core.endsWith("$")) {
    anchoredEnd = true;
    core = core.slice(0, -1);
  }

  let regexStr = "^";
  for (let i = 0; i < core.length; i++) {
    const ch = core[i];
    if (ch === "*") {
      regexStr += ".*";
    } else {
      regexStr += escapeRegexChar(ch);
    }
  }
  if (anchoredEnd) {
    regexStr += "$";
  }

  const regex = new RegExp(regexStr);
  return regex.test(targetPath);
}

export function evaluateBotAccess(
  parsed: ParsedRobotsTxt,
  botName: string,
  targetPath: string
): {
  status: BotAccessStatus;
  matchedGroup: string | null;
  matchedRule: string | null;
} {
  const normalizedBot = botName.toLowerCase();
  const normalizedPath = targetPath.startsWith("/") ? targetPath : `/${targetPath}`;

  let matchedGroup: string | null = null;
  let rules: RobotsRule[] | undefined;

  if (parsed.groups.has(normalizedBot)) {
    matchedGroup = botName;
    rules = parsed.groups.get(normalizedBot);
  } else if (parsed.groups.has("*")) {
    matchedGroup = "*";
    rules = parsed.groups.get("*");
  }

  if (!rules || rules.length === 0) {
    return {
      status: "unspecified",
      matchedGroup,
      matchedRule: null,
    };
  }

  let bestRule: RobotsRule | null = null;
  let bestLength = -1;
  let hasEmptyDisallow = false;

  for (const rule of rules) {
    if (rule.directive === "disallow" && rule.pattern === "") {
      hasEmptyDisallow = true;
      continue;
    }
    if (rule.directive === "allow" && rule.pattern === "") {
      continue;
    }
    if (!patternMatchesPath(rule.pattern, normalizedPath)) {
      continue;
    }

    const matchLen = rule.pattern.length;
    if (
      matchLen > bestLength ||
      (matchLen === bestLength &&
        bestRule?.directive === "disallow" &&
        rule.directive === "allow")
    ) {
      bestRule = rule;
      bestLength = matchLen;
    }
  }

  if (bestRule) {
    const label = bestRule.directive === "allow" ? "Allow" : "Disallow";
    return {
      status: bestRule.directive === "allow" ? "allowed" : "blocked",
      matchedGroup,
      matchedRule: `${label}: ${bestRule.pattern}`,
    };
  }

  if (hasEmptyDisallow) {
    return {
      status: "allowed",
      matchedGroup,
      matchedRule: "Disallow: (empty — allow all)",
    };
  }

  return {
    status: "unspecified",
    matchedGroup,
    matchedRule: null,
  };
}

export function auditRobotsTxt(params: {
  robotsUrl: string;
  found: boolean;
  status: number;
  content: string;
  targetPath: string;
}): RobotsAuditResult {
  const parsed = params.found ? parseRobotsTxt(params.content) : { groups: new Map() };

  const botMatrix: BotMatrixEntry[] = TRACKED_AI_BOTS.map((entry) => {
    if (!params.found) {
      return {
        ...entry,
        status: "unspecified",
        matchedGroup: null,
        matchedRule: null,
      };
    }

    const evaluation = evaluateBotAccess(parsed, entry.bot, params.targetPath);
    return {
      ...entry,
      ...evaluation,
    };
  });

  const allowed = botMatrix.filter((b) => b.status === "allowed").length;
  const blockedBots = botMatrix.filter((b) => b.status === "blocked").map((b) => b.bot);
  const unspecified = botMatrix.filter((b) => b.status === "unspecified").length;

  return {
    url: params.robotsUrl,
    found: params.found,
    status: params.status,
    botMatrix,
    summary: {
      allowed,
      blocked: blockedBots.length,
      unspecified,
      blockedBots,
    },
  };
}
