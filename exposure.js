/**
 * Radius — Algorithm Exposure Transparency Module
 *
 * Makes invisible AI filtering visible by tracking and analysing
 * how content reaches the user: algorithmic prediction, intentional
 * diversification, direct search, or external share.
 *
 * Also classifies content origin: human-written, AI-generated, or hybrid.
 *
 * All data stored locally under 'radius_exposure' in chrome.storage.local.
 */

// ── Schema ──────────────────────────────────────────────────────────

/**
 * @typedef {Object} ContentMetadata
 * @property {string}  content_id         - Unique ID (domain + timestamp hash)
 * @property {string}  source             - Outlet domain
 * @property {string}  source_name        - Human-readable outlet name
 * @property {string}  topic              - politics | science | culture | etc.
 * @property {string}  political_lean     - Seven-point leaning
 * @property {string}  selection_reason   - algorithmic_prediction | intentional_diversification | user_direct_search | external_share
 * @property {string}  content_origin     - human_written | ai_generated | hybrid
 * @property {number}  confidence_score   - 0–1 AI detection confidence
 * @property {number}  timestamp          - Unix ms
 * @property {string}  [prediction_basis] - Why this was predicted (topic match, engagement cluster, etc.)
 */

// ── Selection reason classification ─────────────────────────────────

/**
 * Heuristically classify how a page visit reached the user.
 *
 * In a real integration this would come from platform APIs. Here we
 * infer from observable signals available in a browser extension:
 *
 * - Referrer contains google/bing/duckduckgo → user_direct_search
 * - Referrer contains t.co/facebook/reddit   → external_share
 * - URL contains ?utm_ or /recommended/      → algorithmic_prediction
 * - Visit breaks the user's usual pattern     → intentional_diversification
 *   (different leaning/topic from their top 80%)
 * - Default                                   → algorithmic_prediction
 *   (most feed-based browsing is algorithmically curated)
 */
export function classifySelectionReason(url, referrer, outlet, recentVisits) {
  const ref = (referrer || "").toLowerCase();

  if (/google\.|bing\.|duckduckgo\.|ecosia\.|search\.yahoo\./.test(ref)) {
    return { reason: "user_direct_search", basis: "Arrived via search engine query" };
  }

  if (/t\.co|twitter\.|x\.com|facebook\.|reddit\.|linkedin\.|whatsapp|telegram/.test(ref)) {
    return { reason: "external_share", basis: "Shared via social media or messaging" };
  }

  // Check if this outlet breaks the user's usual pattern → diversification
  if (recentVisits && recentVisits.length >= 5) {
    const leanCounts = {};
    const topicCounts = {};
    for (const v of recentVisits.slice(-30)) {
      leanCounts[v.leaning] = (leanCounts[v.leaning] || 0) + 1;
      topicCounts[v.topic] = (topicCounts[v.topic] || 0) + 1;
    }
    const dominantLean = Object.entries(leanCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const dominantTopic = Object.entries(topicCounts).sort((a, b) => b[1] - a[1])[0]?.[0];

    if (outlet.leaning !== dominantLean && outlet.topic !== dominantTopic) {
      return {
        reason: "intentional_diversification",
        basis: `Different from your usual pattern (${dominantLean}, ${dominantTopic})`
      };
    }
  }

  // URL signals for algorithmic curation
  const urlLower = url.toLowerCase();
  if (/[?&]utm_|\/recommended\/|\/for-you\/|\/trending\/|\/popular\//.test(urlLower)) {
    return { reason: "algorithmic_prediction", basis: "URL contains recommendation/tracking parameters" };
  }

  // Default: most news homepage/feed browsing is algorithmically curated
  return {
    reason: "algorithmic_prediction",
    basis: "Feed-based browsing — content order determined by editorial or algorithmic ranking"
  };
}

// ── Content origin classification ───────────────────────────────────

/**
 * Heuristic signals for AI-generated content detection.
 *
 * In production this would integrate with classifiers. Here we use
 * outlet-level priors: wire services and some digital-native outlets
 * increasingly use AI assistance.
 */
const AI_PRONE_DOMAINS = new Set([
  "buzzfeednews.com", "euronews.com",
]);

const HYBRID_DOMAINS = new Set([
  "apnews.com", "reuters.com",
]);

export function classifyContentOrigin(outlet) {
  if (AI_PRONE_DOMAINS.has(outlet.domain)) {
    return { origin: "ai_generated", confidence: 0.6 };
  }
  if (HYBRID_DOMAINS.has(outlet.domain)) {
    return { origin: "hybrid", confidence: 0.5 };
  }
  return { origin: "human_written", confidence: 0.85 };
}

// ── Build a full content metadata record ────────────────────────────

export function buildContentMetadata(outlet, url, referrer, recentVisits) {
  const { reason, basis } = classifySelectionReason(url, referrer, outlet, recentVisits);
  const { origin, confidence } = classifyContentOrigin(outlet);

  return {
    content_id: `${outlet.domain}-${Date.now()}`,
    source: outlet.domain,
    source_name: outlet.name,
    topic: outlet.topic,
    political_lean: outlet.leaning,
    selection_reason: reason,
    content_origin: origin,
    confidence_score: confidence,
    timestamp: Date.now(),
    prediction_basis: basis,
  };
}

// ── Aggregation logic ───────────────────────────────────────────────

function filterByWindow(records, days) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return records.filter(r => r.timestamp >= cutoff);
}

function pct(count, total) {
  if (total === 0) return 0;
  return Math.round((count / total) * 100);
}

/**
 * Compute aggregate exposure metrics over a time window.
 *
 * @param {ContentMetadata[]} allRecords - Full exposure log
 * @param {number} days - Window in days (default 7)
 * @returns {Object} Aggregated percentages and counts
 */
export function computeExposureMetrics(allRecords, days = 7) {
  const records = filterByWindow(allRecords, days);
  const total = records.length;

  const selectionCounts = {
    algorithmic_prediction: 0,
    intentional_diversification: 0,
    user_direct_search: 0,
    external_share: 0,
  };

  const originCounts = {
    human_written: 0,
    ai_generated: 0,
    hybrid: 0,
  };

  for (const r of records) {
    if (selectionCounts[r.selection_reason] !== undefined) {
      selectionCounts[r.selection_reason]++;
    }
    if (originCounts[r.content_origin] !== undefined) {
      originCounts[r.content_origin]++;
    }
  }

  return {
    total,
    algorithmic_percentage:  pct(selectionCounts.algorithmic_prediction, total),
    diversified_percentage:  pct(selectionCounts.intentional_diversification, total),
    direct_search_percentage: pct(selectionCounts.user_direct_search, total),
    external_share_percentage: pct(selectionCounts.external_share, total),
    human_written_percentage: pct(originCounts.human_written, total),
    ai_generated_percentage:  pct(originCounts.ai_generated, total),
    hybrid_percentage:        pct(originCounts.hybrid, total),
    selectionCounts,
    originCounts,
    recentRecords: records.slice(-10).reverse(),
  };
}

// ── Reinforcement velocity ──────────────────────────────────────────

/**
 * Detect increasing algorithmic concentration over time.
 *
 * Compares the algorithmic content percentage this week vs last week.
 * A positive velocity means the algorithm is tightening its grip.
 * A negative velocity means the user is breaking out.
 *
 * @param {ContentMetadata[]} allRecords
 * @returns {{ thisWeek: number, lastWeek: number, velocity: number, trend: string }}
 */
export function computeReinforcementVelocity(allRecords) {
  const now = Date.now();
  const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const twoWeeksAgo = now - 14 * 24 * 60 * 60 * 1000;

  const thisWeekRecords = allRecords.filter(r => r.timestamp >= oneWeekAgo);
  const lastWeekRecords = allRecords.filter(r => r.timestamp >= twoWeeksAgo && r.timestamp < oneWeekAgo);

  const thisWeekAlgo = thisWeekRecords.filter(r => r.selection_reason === "algorithmic_prediction").length;
  const lastWeekAlgo = lastWeekRecords.filter(r => r.selection_reason === "algorithmic_prediction").length;

  const thisWeekPct = pct(thisWeekAlgo, thisWeekRecords.length);
  const lastWeekPct = pct(lastWeekAlgo, lastWeekRecords.length);

  const velocity = thisWeekPct - lastWeekPct;

  let trend;
  if (lastWeekRecords.length === 0) trend = "insufficient_data";
  else if (velocity > 10) trend = "increasing";
  else if (velocity < -10) trend = "decreasing";
  else trend = "stable";

  return { thisWeek: thisWeekPct, lastWeek: lastWeekPct, velocity, trend };
}

// ── Warning checks ──────────────────────────────────────────────────

/**
 * Return an array of warning objects if thresholds are breached.
 */
export function checkWarnings(metrics) {
  const warnings = [];

  if (metrics.algorithmic_percentage > 80) {
    warnings.push({
      level: "high",
      message: `${metrics.algorithmic_percentage}% of your content is algorithmically selected`,
      detail: "Most of what you see is filtered by predictive algorithms. Try searching for topics directly or following links shared by others.",
    });
  }

  if (metrics.ai_generated_percentage > 60) {
    warnings.push({
      level: "high",
      message: `${metrics.ai_generated_percentage}% of your content may be AI-generated`,
      detail: "A large portion of your reading comes from outlets that use automated content generation. Seek out outlets with original human reporting.",
    });
  }

  return warnings;
}
