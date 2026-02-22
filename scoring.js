/**
 * Radius Scoring Module
 *
 * Computes a diversity score (0–100) for a user's news diet across four
 * independent dimensions, then averages them into a single "Radius Score".
 *
 * Dimensions
 * ──────────
 * 1. Political Spread   – how wide the ideological range of articles is
 * 2. Outlet Variety      – how many outlet *types* the user reads
 * 3. Topic Breadth       – how many topic categories the user covers
 * 4. Source Concentration – whether reading is dominated by a single outlet
 *
 * Every sub-score is 0–100 where higher = more diverse.
 */

// ── Mapping tables ──────────────────────────────────────────────────

/** Seven-point political leaning → numeric value (1 = far-left … 7 = far-right) */
const LEANING_VALUE = {
  "far-left":     1,
  "left":         2,
  "centre-left":  3,
  "centre":       4,
  "centre-right": 5,
  "right":        6,
  "far-right":    7,
};

/** All possible outlet types (5 categories) */
const ALL_TYPES = ["broadsheet", "tabloid", "digital-native", "state-funded", "independent"];

/** All possible topic categories (6 + "other") */
const ALL_TOPICS = ["politics", "science", "culture", "sport", "business", "environment", "other"];

// ── Helpers ─────────────────────────────────────────────────────────

function standardDeviation(values) {
  if (values.length === 0) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const squaredDiffs = values.map(v => (v - mean) ** 2);
  return Math.sqrt(squaredDiffs.reduce((a, b) => a + b, 0) / values.length);
}

/**
 * Filter visits to the last 7 days based on their Unix-ms timestamp.
 */
function filterToCurrentWeek(visits) {
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  return visits.filter(v => v.timestamp >= sevenDaysAgo);
}

// ── Sub-score functions ─────────────────────────────────────────────

/**
 * 1. Political Spread (0–100)
 *
 * Map every visit's leaning to a 1–7 number and compute the standard
 * deviation. The theoretical maximum SD for a uniform distribution
 * across all 7 values is ≈ 2.0. We normalise against that ceiling so
 * a perfectly even spread scores 100 and single-leaning reading scores 0.
 */
function calcPoliticalSpread(visits) {
  if (visits.length === 0) return 0;

  const values = visits.map(v => LEANING_VALUE[v.leaning] ?? 4);
  const sd = standardDeviation(values);

  // Max possible SD: uniform across 1–7 → mean = 4, SD ≈ 2.0
  const maxSD = 2.0;
  return Math.min(100, Math.round((sd / maxSD) * 100));
}

/**
 * 2. Outlet Variety (0–100)
 *
 * Base score: 20 points per distinct outlet type present (max 5 × 20 = 100).
 * Frequency weighting: types visited only once count at 50 % weight,
 * so a user needs sustained engagement for the type to fully count.
 */
function calcOutletVariety(visits) {
  if (visits.length === 0) return 0;

  const typeCounts = {};
  for (const v of visits) {
    typeCounts[v.type] = (typeCounts[v.type] || 0) + 1;
  }

  let weightedCount = 0;
  for (const type of ALL_TYPES) {
    const count = typeCounts[type] || 0;
    if (count === 0) continue;
    // Single visit = 0.5 weight, 2+ visits = full weight
    weightedCount += count === 1 ? 0.5 : 1;
  }

  return Math.min(100, Math.round((weightedCount / ALL_TYPES.length) * 100));
}

/**
 * 3. Topic Breadth (0–100)
 *
 * Similar to outlet variety but over the 7 topic categories (including "other").
 * Base mapping: 1 topic ≈ 14, scaling up to 100 for all 7.
 * Frequency weighting: single visits count at 50 %.
 */
function calcTopicBreadth(visits) {
  if (visits.length === 0) return 0;

  const topicCounts = {};
  for (const v of visits) {
    topicCounts[v.topic] = (topicCounts[v.topic] || 0) + 1;
  }

  let weightedCount = 0;
  for (const topic of ALL_TOPICS) {
    const count = topicCounts[topic] || 0;
    if (count === 0) continue;
    weightedCount += count === 1 ? 0.5 : 1;
  }

  return Math.min(100, Math.round((weightedCount / ALL_TOPICS.length) * 100));
}

/**
 * 4. Source Concentration (0–100)  — inverted
 *
 * Measures how much reading is dominated by a single outlet.
 *   - If the top outlet accounts for ≥ 80 % of visits → score = 0
 *   - If the top outlet accounts for ≤ 20 % of visits → score = 100
 *   - Linear interpolation in between.
 *
 * A high score means reading is well-distributed (good).
 */
function calcSourceConcentration(visits) {
  if (visits.length === 0) return 0;

  const outletCounts = {};
  for (const v of visits) {
    outletCounts[v.domain] = (outletCounts[v.domain] || 0) + 1;
  }

  const maxCount = Math.max(...Object.values(outletCounts));
  const topPercent = maxCount / visits.length;

  // Linear map: 80 %+ → 0, 20 %- → 100
  if (topPercent >= 0.8) return 0;
  if (topPercent <= 0.2) return 100;
  return Math.round(((0.8 - topPercent) / 0.6) * 100);
}

// ── Top outlets helper ──────────────────────────────────────────────

function getTopOutlets(visits, count = 3) {
  const outletCounts = {};
  const outletNames = {};
  for (const v of visits) {
    outletCounts[v.domain] = (outletCounts[v.domain] || 0) + 1;
    outletNames[v.domain] = v.outletName;
  }

  return Object.entries(outletCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([domain, visits]) => ({ domain, name: outletNames[domain], visits }));
}

// ── Political lean distribution ─────────────────────────────────────

/**
 * Compute the distribution of visits across the 7-point political spectrum.
 * Returns an object with each leaning's percentage and count, plus a
 * weighted mean position (1–7) and a human-readable label.
 */
function calcLeanDistribution(visits) {
  const ALL_LEANINGS = ["far-left", "left", "centre-left", "centre", "centre-right", "right", "far-right"];
  const counts = {};
  for (const l of ALL_LEANINGS) counts[l] = 0;
  for (const v of visits) {
    if (counts[v.leaning] !== undefined) counts[v.leaning]++;
  }

  const total = visits.length || 1;
  const distribution = ALL_LEANINGS.map(l => ({
    leaning: l,
    count: counts[l],
    percent: Math.round((counts[l] / total) * 100),
  }));

  // Weighted mean on the 1–7 scale
  const weightedSum = visits.reduce((sum, v) => sum + (LEANING_VALUE[v.leaning] ?? 4), 0);
  const meanPosition = visits.length > 0 ? weightedSum / visits.length : 4;

  // Human-readable lean label based on the mean
  let leanLabel;
  if (meanPosition <= 1.5)      leanLabel = "Far Left";
  else if (meanPosition <= 2.5) leanLabel = "Left";
  else if (meanPosition <= 3.5) leanLabel = "Centre-Left";
  else if (meanPosition <= 4.5) leanLabel = "Centre";
  else if (meanPosition <= 5.5) leanLabel = "Centre-Right";
  else if (meanPosition <= 6.5) leanLabel = "Right";
  else                          leanLabel = "Far Right";

  // Left / centre / right bucket percentages for a simpler 3-way view
  const leftPercent   = distribution.filter(d => LEANING_VALUE[d.leaning] <= 3).reduce((s, d) => s + d.percent, 0);
  const centrePercent = distribution.filter(d => LEANING_VALUE[d.leaning] === 4).reduce((s, d) => s + d.percent, 0);
  const rightPercent  = distribution.filter(d => LEANING_VALUE[d.leaning] >= 5).reduce((s, d) => s + d.percent, 0);

  return { distribution, meanPosition, leanLabel, leftPercent, centrePercent, rightPercent };
}

// ── Public API ──────────────────────────────────────────────────────

/**
 * Compute the full Radius Score object from a raw visits array.
 *
 * @param {Array} allVisits – the complete radius_visits array from storage
 * @param {Object} opts
 * @param {boolean} opts.preFiltered – if true, skip the 7-day filter
 *   (useful for computing scores on an already-filtered slice, e.g. last week)
 * @returns {{ overallScore, politicalSpread, outletVariety, topicBreadth,
 *             sourceConcentration, topOutlets, totalArticles, uniqueOutlets,
 *             leanDistribution }}
 */
export function computeScore(allVisits = [], { preFiltered = false } = {}) {
  const visits = preFiltered ? allVisits : filterToCurrentWeek(allVisits);

  const politicalSpread     = calcPoliticalSpread(visits);
  const outletVariety       = calcOutletVariety(visits);
  const topicBreadth        = calcTopicBreadth(visits);
  const sourceConcentration = calcSourceConcentration(visits);

  const overallScore = Math.round(
    (politicalSpread + outletVariety + topicBreadth + sourceConcentration) / 4
  );

  const uniqueOutletSet = new Set(visits.map(v => v.domain));

  return {
    overallScore,
    politicalSpread,
    outletVariety,
    topicBreadth,
    sourceConcentration,
    leanDistribution: calcLeanDistribution(visits),
    topOutlets: getTopOutlets(visits),
    totalArticles: visits.length,
    uniqueOutlets: uniqueOutletSet.size,
  };
}

/**
 * Return nudge text based on the weakest dimension.
 */
export function getNudge(scores) {
  const dims = [
    { key: "politicalSpread",     value: scores.politicalSpread,     text: "Try reading one outlet outside your usual political range today." },
    { key: "outletVariety",       value: scores.outletVariety,       text: "You've been reading mostly one type of outlet. Mix it up." },
    { key: "topicBreadth",        value: scores.topicBreadth,        text: "You haven't read much beyond politics this week. Explore another topic." },
    { key: "sourceConcentration", value: scores.sourceConcentration, text: "90% of your reading came from one outlet. Branch out." },
  ];

  dims.sort((a, b) => a.value - b.value);
  return dims[0].text;
}

/**
 * "Beyond the Radius" — blindspot analysis.
 *
 * Identifies political leanings, outlet types, and topic categories the
 * user has NOT engaged with this week, then suggests specific outlets
 * from the database that would fill those gaps.
 *
 * @param {Array} visits – already-filtered visits for the current period
 * @param {Array} allOutlets – the full outlet database
 * @returns {{ missingLeanings, missingTypes, missingTopics, suggestions }}
 */
export function computeBlindspots(allVisits = [], allOutlets = []) {
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const visits = allVisits.filter(v => v.timestamp >= sevenDaysAgo);

  const ALL_LEANINGS_LIST = ["far-left", "left", "centre-left", "centre", "centre-right", "right", "far-right"];

  const visitedLeanings = new Set(visits.map(v => v.leaning));
  const visitedTypes    = new Set(visits.map(v => v.type));
  const visitedTopics   = new Set(visits.map(v => v.topic));
  const visitedDomains  = new Set(visits.map(v => v.domain));

  const missingLeanings = ALL_LEANINGS_LIST.filter(l => !visitedLeanings.has(l));
  const missingTypes    = ALL_TYPES.filter(t => !visitedTypes.has(t));
  const missingTopics   = ALL_TOPICS.filter(t => t !== "other" && !visitedTopics.has(t));

  // Suggest outlets that fill the biggest gaps — prioritise unvisited
  // leanings first, then unvisited types, then unvisited topics
  const suggestions = [];
  const usedDomains = new Set();

  for (const leaning of missingLeanings) {
    const match = allOutlets.find(o => o.leaning === leaning && !usedDomains.has(o.domain) && !visitedDomains.has(o.domain));
    if (match) {
      suggestions.push({ ...match, reason: `Covers the ${leaning} perspective you haven't read this week` });
      usedDomains.add(match.domain);
    }
  }

  for (const type of missingTypes) {
    const match = allOutlets.find(o => o.type === type && !usedDomains.has(o.domain) && !visitedDomains.has(o.domain));
    if (match) {
      suggestions.push({ ...match, reason: `A ${type} outlet to diversify your media types` });
      usedDomains.add(match.domain);
    }
  }

  for (const topic of missingTopics) {
    const match = allOutlets.find(o => o.topic === topic && !usedDomains.has(o.domain) && !visitedDomains.has(o.domain));
    if (match) {
      suggestions.push({ ...match, reason: `Covers ${topic} — a topic you haven't explored this week` });
      usedDomains.add(match.domain);
    }
  }

  // Determine overall blindspot severity
  const totalGaps = missingLeanings.length + missingTypes.length + missingTopics.length;
  let severity;
  if (visits.length === 0)  severity = "none";
  else if (totalGaps <= 3)  severity = "low";
  else if (totalGaps <= 7)  severity = "moderate";
  else                      severity = "high";

  return {
    missingLeanings,
    missingTypes,
    missingTopics,
    suggestions: suggestions.slice(0, 5),
    severity,
    totalGaps,
  };
}

/**
 * Curated reading links — each outlet maps to a specific section URL
 * so recommendations can point users to concrete content.
 */
const OUTLET_LINKS = {
  "theguardian.com":    { science: "https://theguardian.com/science", culture: "https://theguardian.com/culture", business: "https://theguardian.com/business", environment: "https://theguardian.com/environment", politics: "https://theguardian.com/politics", sport: "https://theguardian.com/sport", home: "https://theguardian.com" },
  "bbc.co.uk":          { science: "https://bbc.co.uk/news/science_and_environment", culture: "https://bbc.co.uk/culture", business: "https://bbc.co.uk/news/business", politics: "https://bbc.co.uk/news/politics", sport: "https://bbc.co.uk/sport", home: "https://bbc.co.uk/news" },
  "thetimes.co.uk":     { home: "https://thetimes.co.uk" },
  "telegraph.co.uk":    { science: "https://telegraph.co.uk/science", culture: "https://telegraph.co.uk/culture", business: "https://telegraph.co.uk/business", home: "https://telegraph.co.uk" },
  "ft.com":             { home: "https://ft.com" },
  "dailymail.co.uk":    { science: "https://dailymail.co.uk/sciencetech", home: "https://dailymail.co.uk" },
  "mirror.co.uk":       { home: "https://mirror.co.uk" },
  "thesun.co.uk":       { home: "https://thesun.co.uk" },
  "independent.co.uk":  { science: "https://independent.co.uk/news/science", culture: "https://independent.co.uk/arts-entertainment", home: "https://independent.co.uk" },
  "nytimes.com":        { science: "https://nytimes.com/section/science", culture: "https://nytimes.com/section/arts", business: "https://nytimes.com/section/business", home: "https://nytimes.com" },
  "washingtonpost.com": { science: "https://washingtonpost.com/science", business: "https://washingtonpost.com/business", home: "https://washingtonpost.com" },
  "wsj.com":            { home: "https://wsj.com" },
  "foxnews.com":        { science: "https://foxnews.com/science", home: "https://foxnews.com" },
  "npr.org":            { science: "https://npr.org/sections/science", culture: "https://npr.org/sections/culture", home: "https://npr.org" },
  "theatlantic.com":    { science: "https://theatlantic.com/science", culture: "https://theatlantic.com/culture", home: "https://theatlantic.com" },
  "politico.com":       { home: "https://politico.com" },
  "reuters.com":        { business: "https://reuters.com/business", science: "https://reuters.com/technology", home: "https://reuters.com" },
  "apnews.com":         { science: "https://apnews.com/hub/science", business: "https://apnews.com/hub/business", home: "https://apnews.com" },
  "aljazeera.com":      { home: "https://aljazeera.com" },
  "dw.com":             { science: "https://dw.com/en/science", culture: "https://dw.com/en/culture", home: "https://dw.com" },
  "economist.com":      { science: "https://economist.com/science-and-technology", home: "https://economist.com" },
  "wired.com":          { science: "https://wired.com/category/science", home: "https://wired.com" },
  "newscientist.com":   { home: "https://newscientist.com" },
  "nature.com":         { home: "https://nature.com" },
  "euronews.com":       { culture: "https://euronews.com/culture", home: "https://euronews.com" },
  "skynews.com":        { home: "https://news.sky.com" },
  "spectator.co.uk":    { home: "https://spectator.co.uk" },
  "newstatesman.com":   { home: "https://newstatesman.com" },
  "vice.com":           { home: "https://vice.com" },
  "buzzfeednews.com":   { home: "https://buzzfeednews.com" },
  "breitbart.com":      { home: "https://breitbart.com" },
  "jacobinmag.com":     { home: "https://jacobinmag.com" },
  "theintercept.com":   { home: "https://theintercept.com" },
  "motherjones.com":    { environment: "https://motherjones.com/environment", home: "https://motherjones.com" },
  "nationalreview.com": { home: "https://nationalreview.com" },
};

function getOutletLink(domain, topic) {
  const links = OUTLET_LINKS[domain];
  if (!links) return `https://${domain}`;
  return links[topic] || links.home || `https://${domain}`;
}

/**
 * Generate a plain-English weekly summary with specific, actionable
 * reading recommendations including outlet names and direct links.
 *
 * @param {Object} scores - result of computeScore()
 * @param {Array}  allOutlets - the full outlets database
 * @param {Array}  allVisits - raw visits array (for determining what's missing)
 * @returns {string} HTML string with <a> links
 */
export function generateSummary(scores, allOutlets = [], allVisits = []) {
  const { totalArticles, uniqueOutlets, politicalSpread, outletVariety, topicBreadth, sourceConcentration } = scores;

  if (totalArticles === 0) {
    return "No news articles tracked this week. Start browsing to build your Radius score.";
  }

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weekVisits = allVisits.filter(v => v.timestamp >= sevenDaysAgo);
  const visitedDomains = new Set(weekVisits.map(v => v.domain));
  const visitedLeanings = new Set(weekVisits.map(v => v.leaning));
  const visitedTypes = new Set(weekVisits.map(v => v.type));
  const visitedTopics = new Set(weekVisits.map(v => v.topic));

  let parts = [];

  parts.push(`This week you read ${totalArticles} article${totalArticles !== 1 ? "s" : ""} from ${uniqueOutlets} outlet${uniqueOutlets !== 1 ? "s" : ""}.`);

  // ── Political spread recommendations ──────────────────────────────
  if (politicalSpread >= 70) {
    parts.push("Your political spread is strong — you're reading across the spectrum.");
  } else {
    const lean = scores.leanDistribution;
    if (lean) {
      const leanMap = { 1: "far-left", 2: "left", 3: "centre-left", 4: "centre", 5: "centre-right", 6: "right", 7: "far-right" };

      // Find the opposite side of where they're reading
      let targetLeanings = [];
      if (lean.meanPosition <= 3.5) {
        targetLeanings = ["centre-right", "right"];
      } else if (lean.meanPosition >= 4.5) {
        targetLeanings = ["centre-left", "left"];
      } else {
        targetLeanings = ["left", "right"];
      }

      const suggestion = allOutlets.find(o =>
        targetLeanings.includes(o.leaning) && !visitedDomains.has(o.domain)
      );

      if (suggestion) {
        const link = getOutletLink(suggestion.domain, suggestion.topic);
        parts.push(`Your reading leans ${lean.leanLabel.toLowerCase()}. To broaden your political exposure, try <a href="${link}" target="_blank">${suggestion.name}</a> (${suggestion.leaning}).`);
      } else {
        parts.push(`Your reading leans ${lean.leanLabel.toLowerCase()}. Try exploring outlets from the other side of the spectrum.`);
      }
    }
  }

  // ── Outlet variety recommendations ────────────────────────────────
  if (outletVariety < 50) {
    const allTypesList = ["broadsheet", "tabloid", "digital-native", "state-funded", "independent"];
    const missingTypes = allTypesList.filter(t => !visitedTypes.has(t));

    if (missingTypes.length > 0) {
      const targetType = missingTypes[0];
      const suggestion = allOutlets.find(o => o.type === targetType && !visitedDomains.has(o.domain));

      if (suggestion) {
        const link = getOutletLink(suggestion.domain, suggestion.topic);
        parts.push(`You haven't read any ${targetType} outlets this week. Try <a href="${link}" target="_blank">${suggestion.name}</a>.`);
      }
    }
  }

  // ── Topic breadth recommendations ─────────────────────────────────
  if (topicBreadth < 50) {
    const allTopicsList = ["science", "culture", "business", "environment", "sport"];
    const missingTopics = allTopicsList.filter(t => !visitedTopics.has(t));

    if (missingTopics.length > 0) {
      const targetTopic = missingTopics[0];

      // Find an outlet that covers this topic, preferably one already visited
      // (so it's familiar) or else a popular one
      let suggestion = allOutlets.find(o => o.topic === targetTopic && visitedDomains.has(o.domain));
      if (!suggestion) {
        suggestion = allOutlets.find(o => o.topic === targetTopic);
      }
      // Also try outlets that cover the topic as a section even if it's not their primary
      if (!suggestion) {
        suggestion = allOutlets.find(o => OUTLET_LINKS[o.domain]?.[targetTopic]);
      }

      if (suggestion) {
        const link = getOutletLink(suggestion.domain, targetTopic);
        parts.push(`You haven't read any ${targetTopic} coverage this week. Check out the <a href="${link}" target="_blank">${targetTopic} section on ${suggestion.name}</a>.`);
      } else {
        parts.push(`You haven't explored ${targetTopic} this week — consider branching out.`);
      }

      // Suggest a second missing topic if available
      if (missingTopics.length >= 2) {
        const secondTopic = missingTopics[1];
        let secondOutlet = allOutlets.find(o => OUTLET_LINKS[o.domain]?.[secondTopic]);
        if (!secondOutlet) secondOutlet = allOutlets.find(o => o.topic === secondTopic);
        if (secondOutlet) {
          const link2 = getOutletLink(secondOutlet.domain, secondTopic);
          parts.push(`For ${secondTopic}, try <a href="${link2}" target="_blank">${secondOutlet.name}</a>.`);
        }
      }
    }
  }

  // ── Source concentration recommendation ────────────────────────────
  if (sourceConcentration < 30 && scores.topOutlets.length > 0) {
    const topDomain = scores.topOutlets[0].domain;
    const topOutlet = allOutlets.find(o => o.domain === topDomain);
    const alternative = allOutlets.find(o =>
      o.domain !== topDomain &&
      o.topic === (topOutlet?.topic || "politics") &&
      !visitedDomains.has(o.domain)
    );

    if (alternative) {
      const link = getOutletLink(alternative.domain, alternative.topic);
      parts.push(`Most of your reading came from ${scores.topOutlets[0].name}. For a different take on ${alternative.topic}, read <a href="${link}" target="_blank">${alternative.name}</a>.`);
    }
  }

  return parts.join(" ");
}
