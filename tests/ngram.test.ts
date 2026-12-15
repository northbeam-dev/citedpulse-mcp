import test from "node:test";
import assert from "node:assert/strict";
import { analyzeNgramsForTarget } from "../src/parsers/ngram.js";

test("ngram analyzer: computes 1/2/3-gram rankings, stopword filtering, and placement coverage", () => {
  const body = `
    AI search visibility helps brands win citations across answer engines.
    Improving AI search visibility requires static HTML, structured data, and fast loading.
    With strong AI search visibility, engineering teams track AI search visibility week by week.
    Modern SEO teams also inspect robots rules and llms files for AI search visibility.
  `;

  const result = analyzeNgramsForTarget({
    bodyText: body,
    title: "AI Search Visibility Guide for Modern Teams",
    h1Texts: ["Complete AI Search Visibility Checklist"],
    targetKeyword: "ai search visibility",
  });

  assert.equal(result.normalizedTargetKeyword, "ai search visibility");
  assert.equal(result.targetOrder, 3);
  assert.equal(result.exactMatch.count, 5);
  assert.equal(result.exactMatch.rank, 1);
  assert.equal(result.placement.inTitle, true);
  assert.equal(result.placement.inH1, true);
  assert.equal(result.placement.inFirst100Words, true);

  // Top 1-grams should exclude stopwords like "and", "for", "with"
  assert.ok(!result.topNgrams.unigrams.some((u) => u.phrase === "and" || u.phrase === "for"));
  // Top 3-gram #1 should be "ai search visibility"
  assert.equal(result.topNgrams.trigrams[0]?.phrase, "ai search visibility");
  assert.equal(result.topNgrams.trigrams[0]?.count, 5);

  // Constituent breakdown checks
  assert.equal(result.constituentBreakdown.unigrams.length, 3);
  assert.equal(result.constituentBreakdown.bigrams.length, 2);
  assert.equal(result.constituentBreakdown.trigrams.length, 1);
  assert.equal(result.constituentBreakdown.bigrams[0]?.phrase, "ai search");
  assert.equal(result.constituentBreakdown.bigrams[0]?.count, 5);
});

test("ngram analyzer: detects missing placement and zero occurrences accurately", () => {
  const result = analyzeNgramsForTarget({
    bodyText: "Static web pages load fast and remain readable for crawlers.",
    title: "Fast Web Performance",
    h1Texts: ["Web Performance Basics"],
    targetKeyword: "geo readiness",
  });

  assert.equal(result.exactMatch.count, 0);
  assert.equal(result.exactMatch.rank, null);
  assert.equal(result.placement.inTitle, false);
  assert.equal(result.placement.inH1, false);
  assert.equal(result.placement.inFirst100Words, false);
});
