/**
 * Radius — Gemini API Integration
 *
 * Uses Google's Gemini 2.0 Flash with Google Search grounding
 * to generate personalized reading recommendations and find
 * real article links for narrative comparison.
 *
 * Includes local caching (1 hour for recommendations, 30 min for
 * comparisons) and retry with backoff to handle rate limits.
 */

const GEMINI_API_KEY = "AIzaSyCpZNMluZIdTbFoSkUdNpF_0_UuHHQ4E7k";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;

const RECS_CACHE_KEY = "radius_gemini_recs_cache";
const RECS_CACHE_TTL = 60 * 60 * 1000; // 1 hour
const COMPARE_CACHE_KEY = "radius_gemini_compare_cache";
const COMPARE_CACHE_TTL = 30 * 60 * 1000; // 30 minutes

// ── Retry with backoff ──────────────────────────────────────────────

async function callGemini(prompt, useSearch = true, retries = 3) {
  const body = {
    contents: [{ parts: [{ text: prompt }] }],
  };

  if (useSearch) {
    body.tools = [{ google_search: {} }];
  }

  for (let attempt = 0; attempt < retries; attempt++) {
    const resp = await fetch(GEMINI_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (resp.ok) {
      const data = await resp.json();
      if (!data.candidates || !data.candidates[0]?.content?.parts) {
        throw new Error("Unexpected Gemini response format");
      }
      return data.candidates[0].content.parts
        .map(p => p.text || "")
        .join("");
    }

    if (resp.status === 429 && attempt < retries - 1) {
      const wait = Math.pow(2, attempt + 1) * 1000 + Math.random() * 1000;
      console.log(`[Radius] Rate limited, retrying in ${Math.round(wait / 1000)}s...`);
      await new Promise(r => setTimeout(r, wait));
      continue;
    }

    throw new Error(`Gemini API error: ${resp.status}`);
  }
}

// ── Cache helpers ───────────────────────────────────────────────────

async function getCache(key) {
  try {
    const result = await chrome.storage.local.get(key);
    return result[key] || null;
  } catch { return null; }
}

async function setCache(key, data, ttl) {
  try {
    await chrome.storage.local.set({
      [key]: { data, timestamp: Date.now(), ttl }
    });
  } catch { /* ignore */ }
}

function isCacheValid(entry) {
  if (!entry || !entry.data || !entry.timestamp) return false;
  return (Date.now() - entry.timestamp) < (entry.ttl || RECS_CACHE_TTL);
}

// ── JSON extraction from Gemini response ────────────────────────────

function extractJSON(text) {
  const match = text.match(/\[[\s\S]*?\]/);
  if (match) {
    try { return JSON.parse(match[0]); } catch { /* fall through */ }
  }

  const blockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (blockMatch) {
    try { return JSON.parse(blockMatch[1].trim()); } catch { /* fall through */ }
  }

  try { return JSON.parse(text); } catch { /* fall through */ }
  return null;
}

// ── Personalized recommendations for the dashboard ──────────────────

export async function getPersonalizedRecommendations(scores, visits) {
  // Check cache first
  const cached = await getCache(RECS_CACHE_KEY);
  if (isCacheValid(cached)) {
    console.log("[Radius] Using cached Gemini recommendations");
    return cached.data;
  }

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recent = visits.filter(v => v.timestamp >= sevenDaysAgo);

  const topicCounts = {};
  const leanCounts = {};
  const outletCounts = {};

  for (const v of recent) {
    topicCounts[v.topic] = (topicCounts[v.topic] || 0) + 1;
    leanCounts[v.leaning] = (leanCounts[v.leaning] || 0) + 1;
    outletCounts[v.outletName || v.domain] = (outletCounts[v.outletName || v.domain] || 0) + 1;
  }

  const topTopics = Object.entries(topicCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]);
  const topLeanings = Object.entries(leanCounts).sort((a, b) => b[1] - a[1]).slice(0, 2).map(e => e[0]);
  const topOutlets = Object.entries(outletCounts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(e => e[0]);

  const lean = scores.leanDistribution;
  const leanSummary = lean ? `${lean.leftPercent}% left, ${lean.centrePercent}% centre, ${lean.rightPercent}% right` : "unknown";

  const prompt = `You are a news diversity assistant. Based on this user's reading habits from the past week, recommend 4 specific, real news articles they should read RIGHT NOW to diversify their news diet.

User profile:
- Articles read this week: ${recent.length}
- Most read topics: ${topTopics.join(", ") || "none yet"}
- Political lean distribution: ${leanSummary}
- Most read outlets: ${topOutlets.join(", ") || "none yet"}
- Diversity score: ${scores.overallScore}/100
- Most read leanings: ${topLeanings.join(", ") || "unknown"}

Requirements:
- Each recommendation should CHALLENGE their current reading pattern
- If they read mostly left, recommend centre or right articles (and vice versa)
- If they read mostly politics, recommend science, culture, or business articles
- Recommend articles from DIFFERENT outlets than their most-read
- Articles must be REAL, CURRENT (published within the last 7 days), from major reputable outlets
- Include the actual working URL

Respond ONLY with a JSON array, no other text:
[
  {
    "title": "Exact article headline",
    "outlet": "Outlet name",
    "url": "https://full-url-to-article",
    "topic": "topic category",
    "reason": "One sentence on why this diversifies their diet"
  }
]`;

  const raw = await callGemini(prompt, true);
  const parsed = extractJSON(raw);

  if (!parsed || !Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("Could not parse Gemini recommendations");
  }

  const results = parsed.filter(r => r.title && r.url && r.outlet).slice(0, 4);

  // Cache for 1 hour
  await setCache(RECS_CACHE_KEY, results, RECS_CACHE_TTL);

  return results;
}

// ── Narrative comparison: find real articles on a topic ──────────────

export async function getComparisonArticles(headline, domain) {
  // Cache key based on headline
  const cacheKey = COMPARE_CACHE_KEY + "_" + btoa(encodeURIComponent(headline)).slice(0, 30);

  const cached = await getCache(cacheKey);
  if (isCacheValid(cached)) {
    return cached.data;
  }

  const prompt = `Find 6 real, currently available news articles covering the same topic as this headline, from outlets with different political perspectives:

Headline: "${headline}"
Source: ${domain}

Find articles from a MIX of left-leaning, centre, and right-leaning outlets.
Articles must be REAL and CURRENTLY ACCESSIBLE online.

Respond ONLY with a JSON array, no other text:
[
  {
    "title": "Exact article headline",
    "outlet": "Outlet name",
    "url": "https://full-url",
    "lean": "left|centre|right"
  }
]`;

  const raw = await callGemini(prompt, true);
  const parsed = extractJSON(raw);

  if (!parsed || !Array.isArray(parsed) || parsed.length === 0) {
    return null;
  }

  const results = parsed.filter(r => r.title && r.url && r.outlet).slice(0, 6);

  await setCache(cacheKey, results, COMPARE_CACHE_TTL);

  return results;
}
