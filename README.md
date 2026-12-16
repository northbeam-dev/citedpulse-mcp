# CitedPulse MCP Server (`citedpulse-mcp`)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-339933.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)](https://www.typescriptlang.org/)
[![MCP](https://img.shields.io/badge/MCP-stdio-black.svg)](https://modelcontextprotocol.io/)
[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/northbeam-dev/citedpulse-mcp)

[![citedpulse-mcp MCP server](https://glama.ai/mcp/servers/northbeam-dev/citedpulse-mcp/badge)](https://glama.ai/mcp/servers/northbeam-dev/citedpulse-mcp)

A lightweight, **free, zero-API-key, read-only** [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server for **Generative Engine Optimization (GEO)** and technical SEO diagnostics.

Built and maintained by [CitedPulse](https://citedpulse.com).

## Highlights

- **Zero API keys, zero paid accounts**: Runs locally over `stdio` on Node.js >= 18 with no external credentials required.
- **Strictly read-only**: Every tool declares MCP `readOnlyHint: true`, `destructiveHint: false`, and `idempotentHint: true`.
- **Built-in SSRF protection**: Allows only `http:` / `https:`, blocks `localhost`, `*.local`, `*.internal`, `*.localhost`, private/loopback/link-local/CGNAT/reserved IPv4 & IPv6 ranges (including IPv4-mapped `::ffff:` addresses), verifies DNS lookup results, re-validates every HTTP redirect hop (max 5 hops), and enforces a 10s timeout + 2 MB response size cap.
- **MIT licensed** open-source TypeScript codebase.

---

## Available Tools

### 1. `check_geo_readiness`

Audits a public webpage's readiness to be crawled, parsed, and cited by AI answer engines.

- **Input**: `url` (`string`, required) — Full public HTTP(S) URL (e.g. `https://citedpulse.com`).
- **Checks**:
  - `/robots.txt` AI crawler access matrix covering `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Perplexity-User`, `ClaudeBot`, `Claude-SearchBot`, `Claude-User`, `CCBot`, and `Google-Extended` using RFC 9309 precedence (specific `User-agent` > `*`, longest match, `Allow` breaks ties over `Disallow`).
  - Static no-JS HTML readability: `<title>`, `<meta name="description">`, `<h1>` count and text, static word/character counts, and blank CSR SPA risk detection.
  - Structured & machine-readable signals: JSON-LD `@type` extraction (flattening `@graph` and arrays, reporting malformed JSON blocks), `/llms.txt` & `/llms-full.txt` probes, `<link rel="alternate" type="text/markdown">`, `<link rel="canonical">`, and `hreflang` entries.
  - Transparent **0–100 GEO Readiness Score** with itemized breakdown and prioritized fixes.

### 2. `check_llms_txt`

Validates a domain's `/llms.txt` and `/llms-full.txt` implementation against the [llmstxt.org](https://llmstxt.org) specification.

- **Input**: `domain` (`string`, required) — Bare domain or full URL (e.g. `citedpulse.com` or `https://llmstxt.org`).
- **Checks**:
  - Existence, HTTP status, `Content-Type`, byte size, line count, word count, and estimated tokens for both `/llms.txt` and `/llms-full.txt` (guards against SPA 200 HTML catch-all fallbacks).
  - Specification compliance: `# H1` title, `> blockquote` summary, `## H2` sections, and `- [Title](URL): description` link entries.
  - Sampled link liveness verification (up to 8 unique links, concurrency-limited, SSRF-guarded, `HEAD` with automatic `GET` fallback) with alive/broken counts and failure rate.
  - **0–100 Score** and actionable recommendations.

### 3. `audit_ngram_density`

Performs on-page 1-gram, 2-gram, and 3-gram keyword density and topical prominence auditing for SEO and GEO landing pages.

- **Input**:
  - `url` (`string`, required) — Full public HTTP(S) URL.
  - `target_keyword` (`string`, required) — Keyword or phrase to audit (e.g. `llms txt` or `ai search visibility`).
- **Checks**:
  - Total visible static word count (with 1,200–1,600 word reference band).
  - Top 10 `1-gram`, `2-gram`, and `3-gram` frequency tables (filtering English stopwords for 1-grams and leading/trailing stopword noise for 2/3-grams).
  - Exact phrase rank, occurrence count, and density percentage, plus constituent breakdown across 1/2/3-gram orders.
  - Placement coverage in `<title>`, `<h1>`, and the opening 100 visible words (BLUF).

---

## Quick Start & Client Configuration

Run directly with `npx` (Node.js >= 18):

```bash
npx -y github:northbeam-dev/citedpulse-mcp
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "citedpulse": {
      "command": "npx",
      "args": ["-y", "github:northbeam-dev/citedpulse-mcp"]
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "citedpulse": {
      "command": "npx",
      "args": ["-y", "github:northbeam-dev/citedpulse-mcp"]
    }
  }
}
```

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "citedpulse": {
      "command": "npx",
      "args": ["-y", "github:northbeam-dev/citedpulse-mcp"]
    }
  }
}
```

### VS Code

Add to `.vscode/mcp.json` in your workspace:

```json
{
  "servers": {
    "citedpulse": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:northbeam-dev/citedpulse-mcp"]
    }
  }
}
```

---

## Example Output Snippets

### `check_geo_readiness` (`https://citedpulse.com`)

```markdown
# GEO Readiness Report: https://citedpulse.com/

- **Overall Score:** 100/100 (Grade A)
- **HTTP Status:** 200
- **Breakdown:** AI Crawler Access 30/30 | Static HTML 30/30 | Structured Data & Canonical 20/20 | Machine-Readable Signals 20/20

## 1. AI Crawler Matrix (`/robots.txt`)
- **robots.txt:** Found (HTTP 200)
- **Summary:** 10 allowed, 0 blocked, 0 unspecified

## 2. Static No-JS HTML Readability
- **Static Text (no JS):** 4769 words
- **Blank CSR SPA Suspected:** No
```

### `check_llms_txt` (`llmstxt.org`)

```markdown
# llms.txt Validation Report: https://llmstxt.org

- **Score:** 90/100 (Grade A)
- **Breakdown:** /llms.txt Presence 30/30 | Format Compliance 45/45 | /llms-full.txt 0/10 | Link Health 15/15
- **H1 Title:** Yes ("llms.txt")
- **Sampled Link Liveness:** Checked: 3 | Alive: 3 | Broken: 0 | Failure Rate: 0%
```

### `audit_ngram_density` (`https://llmstxt.org`, target: `llms txt`)

```markdown
# N-gram Keyword Density Audit: https://llmstxt.org/

- **Target Keyword:** `llms txt` (normalized: `llms txt`, 2-gram)
- **Total Visible Words:** 2049 (long-form (>1600))
- **Exact Phrase Stats:** 50 occurrences | Density: 2.44% | Rank: #1
- **Placement Coverage:** Title: Hit | H1: Hit | First 100 Words: Hit
```

---

## Security Model

All outbound requests pass through `src/security/ssrf.ts`:

1. **Strict protocol whitelist**: Only `http:` and `https:` are permitted. Embedded URL credentials are rejected.
2. **Hostname & IP filtering**: Blocks `localhost`, `*.localhost`, `*.local`, `*.internal`, single-label hostnames, IPv4 private/loopback/link-local/CGNAT/multicast/reserved CIDRs (`0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `224.0.0.0/4`, `240.0.0.0/4`), and IPv6 `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, plus IPv4-mapped (`::ffff:0:0/96`), NAT64, and 6to4 private targets.
3. **DNS verification**: Calls `dns.lookup(..., { all: true, verbatim: true })` and blocks if any returned address falls inside a disallowed range.
4. **Redirect hop validation**: Redirects are followed manually (`max 5` hops) and every `Location` target is re-validated before fetching.
5. **Resource caps**: 10-second request timeout, 2 MB max response body, and honest `CitedPulse-MCP/1.0.0 (+https://citedpulse.com)` User-Agent.

---

## Local Development

```bash
git clone https://github.com/northbeam-dev/citedpulse-mcp.git
cd citedpulse-mcp
npm install
npm run build
npm test
npm run test:e2e
```

---

## Deeper Multi-Engine AI Citation Monitoring

`citedpulse-mcp` covers technical GEO readiness locally with zero API keys. For recurring multi-engine AI citation tracking across ChatGPT, Perplexity, Claude, and Gemini, visit **[CitedPulse](https://citedpulse.com)**.

## License

[MIT](./LICENSE)
