import type { NgramEntry, TargetNgramObservation } from "../types.js";

export const ENGLISH_STOPWORDS = new Set([
  "a", "about", "above", "after", "again", "against", "all", "am", "an", "and",
  "any", "are", "aren't", "as", "at", "be", "because", "been", "before", "being",
  "below", "between", "both", "but", "by", "can", "can't", "cannot", "could",
  "couldn't", "did", "didn't", "do", "does", "doesn't", "doing", "don't", "down",
  "during", "each", "few", "for", "from", "further", "had", "hadn't", "has",
  "hasn't", "have", "haven't", "having", "he", "he'd", "he'll", "he's", "her",
  "here", "here's", "hers", "herself", "him", "himself", "his", "how", "how's",
  "i", "i'd", "i'll", "i'm", "i've", "if", "in", "into", "is", "isn't", "it",
  "it's", "its", "itself", "just", "let's", "may", "me", "might", "more", "most",
  "must", "mustn't", "my", "myself", "no", "nor", "not", "now", "of", "off", "on",
  "once", "only", "or", "other", "ought", "our", "ours", "ourselves", "out",
  "over", "own", "same", "shall", "shan't", "she", "she'd", "she'll", "she's",
  "should", "shouldn't", "so", "some", "such", "than", "that", "that's", "the",
  "their", "theirs", "them", "themselves", "then", "there", "there's", "these",
  "they", "they'd", "they'll", "they're", "they've", "this", "those", "through",
  "to", "too", "under", "until", "up", "us", "very", "was", "wasn't", "we",
  "we'd", "we'll", "we're", "we've", "were", "weren't", "what", "what's", "when",
  "when's", "where", "where's", "which", "while", "who", "who's", "whom", "why",
  "why's", "will", "with", "won't", "would", "wouldn't", "you", "you'd", "you'll",
  "you're", "you've", "your", "yours", "yourself", "yourselves",
]);

export function tokenizeText(text: string): string[] {
  if (!text) return [];
  const normalized = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘`]/g, "'");

  const matches = normalized.match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu);
  if (!matches) return [];

  return matches
    .map((token) => token.replace(/^'+|'+$/g, ""))
    .filter((token) => token.length > 0);
}

export function isStopword(token: string): boolean {
  return ENGLISH_STOPWORDS.has(token) || (token.length === 1 && !/^\d$/.test(token));
}

function toDensity(count: number, totalWords: number): number {
  if (totalWords <= 0 || count <= 0) return 0;
  return Number(((count / totalWords) * 100).toFixed(2));
}

export function buildRankedNgrams(
  tokens: string[],
  order: number,
  options?: {
    preservePhrases?: Set<string>;
    filterStopwords?: boolean;
  }
): {
  ranked: NgramEntry[];
  indexByPhrase: Map<string, { rank: number; entry: NgramEntry }>;
} {
  const counts = new Map<string, number>();
  const totalWords = tokens.length;
  const preserve = options?.preservePhrases ?? new Set<string>();
  const filterStopwords = options?.filterStopwords ?? true;

  if (order < 1 || tokens.length < order) {
    return { ranked: [], indexByPhrase: new Map() };
  }

  for (let i = 0; i <= tokens.length - order; i++) {
    const slice = tokens.slice(i, i + order);
    const phrase = slice.join(" ");

    if (filterStopwords && !preserve.has(phrase)) {
      if (order === 1) {
        if (isStopword(slice[0])) continue;
      } else {
        // For 2-gram and 3-gram+, remove noise phrases with leading or trailing stopwords
        if (isStopword(slice[0]) || isStopword(slice[slice.length - 1])) {
          continue;
        }
      }
    }

    counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
  }

  const ranked: NgramEntry[] = Array.from(counts.entries())
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })
    .map(([phrase, count]) => ({
      phrase,
      count,
      densityPercent: toDensity(count, totalWords),
    }));

  const indexByPhrase = new Map<string, { rank: number; entry: NgramEntry }>();
  ranked.forEach((entry, idx) => {
    indexByPhrase.set(entry.phrase, { rank: idx + 1, entry });
  });

  return { ranked, indexByPhrase };
}

export function containsTokenSequence(
  haystack: string[],
  needle: string[]
): boolean {
  if (needle.length === 0 || haystack.length < needle.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let matched = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

export function extractTargetSubphrases(targetTokens: string[], order: number): string[] {
  if (targetTokens.length < order || order < 1) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i <= targetTokens.length - order; i++) {
    const phrase = targetTokens.slice(i, i + order).join(" ");
    if (!seen.has(phrase)) {
      seen.add(phrase);
      out.push(phrase);
    }
  }
  return out;
}

export function analyzeNgramsForTarget(params: {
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
} {
  const topK = params.topK ?? 10;
  const bodyTokens = tokenizeText(params.bodyText);
  const targetTokens = tokenizeText(params.targetKeyword);

  if (targetTokens.length === 0) {
    throw new Error("target_keyword must contain at least one alphanumeric word.");
  }

  const normalizedTargetKeyword = targetTokens.join(" ");
  const targetOrder = targetTokens.length;

  const targetUnigrams = extractTargetSubphrases(targetTokens, 1);
  const targetBigrams = extractTargetSubphrases(targetTokens, 2);
  const targetTrigrams = extractTargetSubphrases(targetTokens, 3);

  const preserve1 = new Set(targetUnigrams);
  const preserve2 = new Set(targetBigrams);
  const preserve3 = new Set(targetTrigrams);

  const uni = buildRankedNgrams(bodyTokens, 1, {
    preservePhrases: preserve1,
    filterStopwords: true,
  });
  const bi = buildRankedNgrams(bodyTokens, 2, {
    preservePhrases: preserve2,
    filterStopwords: true,
  });
  const tri = buildRankedNgrams(bodyTokens, 3, {
    preservePhrases: preserve3,
    filterStopwords: true,
  });

  // For top-10 display of unigrams, exclude pure stopwords even if they appeared inside a multi-word target_keyword
  const topUnigrams = uni.ranked
    .filter((entry) => !isStopword(entry.phrase) || targetOrder === 1)
    .slice(0, topK);

  const lookupObservation = (
    phrase: string,
    order: number,
    table: { ranked: NgramEntry[]; indexByPhrase: Map<string, { rank: number; entry: NgramEntry }> }
  ): TargetNgramObservation => {
    const found = table.indexByPhrase.get(phrase);
    if (!found) {
      return {
        phrase,
        order,
        count: 0,
        rank: null,
        totalUniqueAtOrder: table.ranked.length,
        densityPercent: 0,
      };
    }
    return {
      phrase,
      order,
      count: found.entry.count,
      rank: found.rank,
      totalUniqueAtOrder: table.ranked.length,
      densityPercent: found.entry.densityPercent,
    };
  };

  let exactMatch: TargetNgramObservation;
  if (targetOrder === 1) {
    exactMatch = lookupObservation(normalizedTargetKeyword, 1, uni);
  } else if (targetOrder === 2) {
    exactMatch = lookupObservation(normalizedTargetKeyword, 2, bi);
  } else if (targetOrder === 3) {
    exactMatch = lookupObservation(normalizedTargetKeyword, 3, tri);
  } else {
    const customTable = buildRankedNgrams(bodyTokens, targetOrder, {
      preservePhrases: new Set([normalizedTargetKeyword]),
      filterStopwords: false,
    });
    exactMatch = lookupObservation(normalizedTargetKeyword, targetOrder, customTable);
  }

  const titleTokens = tokenizeText(params.title ?? "");
  const h1TokenLists = params.h1Texts.map((t) => tokenizeText(t));
  const first100Tokens = bodyTokens.slice(0, 100);

  return {
    totalWords: bodyTokens.length,
    normalizedTargetKeyword,
    targetOrder,
    exactMatch,
    constituentBreakdown: {
      unigrams: targetUnigrams.map((p) => lookupObservation(p, 1, uni)),
      bigrams: targetBigrams.map((p) => lookupObservation(p, 2, bi)),
      trigrams: targetTrigrams.map((p) => lookupObservation(p, 3, tri)),
    },
    placement: {
      inTitle: containsTokenSequence(titleTokens, targetTokens),
      inH1: h1TokenLists.some((tokens) => containsTokenSequence(tokens, targetTokens)),
      inFirst100Words: containsTokenSequence(first100Tokens, targetTokens),
    },
    topNgrams: {
      unigrams: topUnigrams,
      bigrams: bi.ranked.slice(0, topK),
      trigrams: tri.ranked.slice(0, topK),
    },
  };
}
