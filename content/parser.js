/**
 * Radius — Article Detection & Text Extraction
 *
 * Determines whether the current page is a news article and,
 * if so, extracts structured content for analysis.
 *
 * Confidence threshold must be met before the overlay activates.
 * Exposes via window.RadiusParser.
 */

window.RadiusParser = (() => {
  const CONFIDENCE_THRESHOLD = 0.20;

  // Domains that are never news articles
  const EXCLUDED_DOMAINS = new Set([
    "google.com", "youtube.com", "facebook.com", "twitter.com", "x.com",
    "instagram.com", "tiktok.com", "reddit.com", "amazon.com", "ebay.com",
    "linkedin.com", "pinterest.com", "wikipedia.org", "github.com",
    "stackoverflow.com", "netflix.com", "spotify.com", "twitch.tv",
    "discord.com", "whatsapp.com", "zoom.us", "microsoft.com",
    "apple.com", "mail.google.com",
  ]);

  function getDomain() {
    return location.hostname.replace(/^www\./, "");
  }

  // ── Headline detection ────────────────────────────────────────────

  function findHeadline() {
    // Priority: og:title → <h1> → document.title
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) return ogTitle.content.trim();

    const h1 = document.querySelector("article h1, .article h1, [role=main] h1, h1");
    if (h1 && h1.textContent.trim().length > 10) return h1.textContent.trim();

    return document.title.trim();
  }

  // ── Author detection ──────────────────────────────────────────────

  function findAuthor() {
    const selectors = [
      '[rel="author"]', '[class*="author"]', '[class*="byline"]',
      '[itemprop="author"]', '[data-testid*="author"]',
      'meta[name="author"]', 'meta[property="article:author"]',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const text = (el.content || el.textContent || "").trim();
      if (text.length > 2 && text.length < 120) return text;
    }
    return null;
  }

  // ── Date detection ────────────────────────────────────────────────

  function findPublishDate() {
    const metaSelectors = [
      'meta[property="article:published_time"]',
      'meta[name="date"]',
      'meta[name="pubdate"]',
      'meta[name="publishdate"]',
      'meta[property="og:article:published_time"]',
      'time[datetime]',
      '[class*="date"]',
      '[class*="publish"]',
    ];
    for (const sel of metaSelectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const val = el.content || el.dateTime || el.textContent || "";
      if (val.trim()) return val.trim();
    }
    return null;
  }

  // ── Article body extraction ───────────────────────────────────────

  function extractArticleText() {
    // Try <article> first, then common content containers
    const candidates = [
      document.querySelector("article"),
      document.querySelector('[role="main"] [class*="article"]'),
      document.querySelector('[class*="article-body"]'),
      document.querySelector('[class*="story-body"]'),
      document.querySelector('[class*="post-content"]'),
      document.querySelector('[class*="entry-content"]'),
      document.querySelector('[itemprop="articleBody"]'),
      document.querySelector('[data-testid="article-body"]'),
      document.querySelector('[role="main"]'),
      document.querySelector("main"),
    ];

    let container = null;
    for (const c of candidates) {
      if (c) { container = c; break; }
    }

    // If no container found, fall back to all <p> tags on the page
    if (!container) container = document.body;

    const paragraphs = [...container.querySelectorAll("p")]
      .map(p => p.textContent.trim())
      .filter(t => t.length > 20);

    const text = paragraphs.join("\n\n");
    const html = container.innerHTML || "";

    return { text, paragraphs, html };
  }

  // ── Paragraph density check ───────────────────────────────────────

  function getParagraphDensity() {
    const ps = document.querySelectorAll("article p, [role=main] p, main p, .article p");
    const substantive = [...ps].filter(p => p.textContent.trim().length > 50);
    return substantive.length;
  }

  // ── Structured content check ──────────────────────────────────────

  function hasStructuredContent() {
    const hasArticleTag = !!document.querySelector("article");
    const hasJsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')]
      .some(s => {
        try {
          const data = JSON.parse(s.textContent);
          const type = data["@type"] || (Array.isArray(data["@graph"]) && data["@graph"].find(g => g["@type"] === "NewsArticle"));
          return type === "NewsArticle" || type === "Article" || type === "ReportageNewsArticle";
        } catch { return false; }
      });
    const hasOgArticle = !!document.querySelector('meta[property="og:type"][content="article"]');

    return hasArticleTag || hasJsonLd || hasOgArticle;
  }

  // ── Confidence scoring ────────────────────────────────────────────

  function computeConfidence() {
    const domain = getDomain();
    if (EXCLUDED_DOMAINS.has(domain)) return { score: 0, signals: { excluded: true } };

    let score = 0;
    const signals = {};

    // Headline (0.15)
    const headline = findHeadline();
    if (headline && headline.length > 15 && headline.length < 300) {
      score += 0.15;
      signals.headline = true;
    }

    // Paragraph density (0.25)
    const density = getParagraphDensity();
    if (density >= 3) {
      score += Math.min(0.25, density * 0.03);
      signals.paragraphDensity = density;
    }

    // Author (0.15)
    const author = findAuthor();
    if (author) {
      score += 0.15;
      signals.author = author;
    }

    // Date (0.1)
    const pubDate = findPublishDate();
    if (pubDate) {
      score += 0.1;
      signals.publishDate = pubDate;
    }

    // Structured content (0.2)
    if (hasStructuredContent()) {
      score += 0.2;
      signals.structuredContent = true;
    }

    // URL pattern (0.1)
    const path = location.pathname;
    if (/\/\d{4}\/\d{2}\//.test(path) || /\/article\//.test(path) || /\/story\//.test(path) || /\/news\//.test(path)) {
      score += 0.1;
      signals.urlPattern = true;
    }

    // Known news domain boost (0.05)
    if (window.RadiusOutletMap && window.RadiusOutletMap.has(domain)) {
      score += 0.05;
      signals.knownOutlet = true;
    }

    score = Math.min(score, 1);
    signals.totalScore = Math.round(score * 100) / 100;
    return { score, signals };
  }

  // ── Main parse function ───────────────────────────────────────────

  function parse() {
    const { score, signals } = computeConfidence();

    if (score < CONFIDENCE_THRESHOLD) {
      return { isArticle: false, confidence: score, signals };
    }

    const { text, paragraphs, html } = extractArticleText();

    if (text.length < 50) {
      return { isArticle: false, confidence: score, signals, reason: "insufficient_text" };
    }

    return {
      isArticle: true,
      confidence: score,
      signals,
      headline: findHeadline(),
      author: findAuthor(),
      publishDate: findPublishDate(),
      domain: getDomain(),
      url: location.href,
      text,
      paragraphs,
      html,
      wordCount: text.split(/\s+/).length,
    };
  }

  return { parse, CONFIDENCE_THRESHOLD };
})();
