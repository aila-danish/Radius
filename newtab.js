import { computeScore, getNudge, generateSummary, computeBlindspots } from "./scoring.js";
import { outlets } from "./outlets.js";
import { computeExposureMetrics, computeReinforcementVelocity, checkWarnings, buildContentMetadata } from "./exposure.js";
import { outletMap } from "./outlets.js";
import { getPersonalizedRecommendations } from "./gemini.js";

// ── Palette ─────────────────────────────────────────────────────────
// Green is used only as an accent. Most of the UI is neutral grays.
// The ring colours use the full five-colour palette for distinction.

const RING_COLORS = [
  "#DAD7CD", // Warm Sand    – Source Concentration (innermost)
  "#A3B18A", // Light Moss   – Topic Breadth
  "#588157", // Sage         – Outlet Variety
  "#344E41", // Charcoal     – Political Spread (outermost)
];

const DIMENSION_LABELS = [
  "Source Concentration",
  "Topic Breadth",
  "Outlet Variety",
  "Political Spread",
];

const DIMENSION_KEYS = [
  "sourceConcentration",
  "topicBreadth",
  "outletVariety",
  "politicalSpread",
];

const LEAN_SHORT = {
  "far-left": "FL",
  "left": "L",
  "centre-left": "CL",
  "centre": "C",
  "centre-right": "CR",
  "right": "R",
  "far-right": "FR",
};

// ── Theme toggle ────────────────────────────────────────────────────

document.getElementById("themeToggle").addEventListener("click", () => {
  document.documentElement.classList.toggle("dark");
  const isDark = document.documentElement.classList.contains("dark");
  localStorage.setItem("radius_theme", isDark ? "dark" : "light");
});

// ── SVG ring builder (no score inside) ──────────────────────────────

function buildRingsSVG(scores, size = 220) {
  const cx = size / 2;
  const cy = size / 2;
  const strokeWidth = 12;
  const gap = 4;
  const startAngle = 210;

  const isDark = document.documentElement.classList.contains("dark");
  const trackColor = isDark ? "#2a2a2a" : "#e8e6e1";

  let svg = `<svg viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">`;

  for (let i = 0; i < 4; i++) {
    const score = scores[DIMENSION_KEYS[i]];
    const radius = 30 + i * (strokeWidth + gap);
    const maxSweep = 300;
    const sweep = (score / 100) * maxSweep;

    svg += describeArc(cx, cy, radius, startAngle, startAngle + maxSweep, strokeWidth, trackColor);
    if (sweep > 0) {
      svg += describeArc(cx, cy, radius, startAngle, startAngle + sweep, strokeWidth, RING_COLORS[i]);
    }
  }

  svg += "</svg>";
  return svg;
}

function describeArc(cx, cy, r, startDeg, endDeg, width, color) {
  const startRad = (startDeg - 90) * (Math.PI / 180);
  const endRad = (endDeg - 90) * (Math.PI / 180);

  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);

  const largeArc = (endDeg - startDeg) > 180 ? 1 : 0;

  return `<path d="M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}"
    fill="none" stroke="${color}" stroke-width="${width}"
    stroke-linecap="round" />`;
}

// ── Political lean spectrum ─────────────────────────────────────────

function buildLeanCard(scores) {
  const lean = scores.leanDistribution;
  if (!lean) return "";

  const maxPct = Math.max(...lean.distribution.map(d => d.percent), 1);
  const barColors = ["#04BADE", "#04BADE", "#5DAFCC", "#9A9A9A", "#E08878", "#FF6961", "#FF6961"];

  let barsHTML = "";
  lean.distribution.forEach((d, i) => {
    const h = d.percent > 0 ? Math.max(8, (d.percent / maxPct) * 100) : 3;
    barsHTML += `
      <div class="lean-bar-col">
        <div class="lean-bar-pct">${d.percent > 0 ? d.percent + "%" : ""}</div>
        <div class="lean-bar-wrapper">
          <div class="lean-bar" style="height:${h}px;background:${barColors[i]}"></div>
        </div>
        <div class="lean-bar-label">${LEAN_SHORT[d.leaning]}</div>
      </div>`;
  });

  return `
    <div class="card lean-card">
      <div class="card-title">Political Lean</div>
      <div class="lean-header">
        <span class="lean-label">${lean.leanLabel}</span>
        <span class="lean-sublabel">weighted average of your reading</span>
      </div>
      <div class="lean-spectrum">${barsHTML}</div>
      <div class="lean-tri-split">
        <div class="lean-tri-block">
          <div class="lean-tri-pct">${lean.leftPercent}%</div>
          <div class="lean-tri-label">Left</div>
        </div>
        <div class="lean-tri-block">
          <div class="lean-tri-pct">${lean.centrePercent}%</div>
          <div class="lean-tri-label">Centre</div>
        </div>
        <div class="lean-tri-block">
          <div class="lean-tri-pct">${lean.rightPercent}%</div>
          <div class="lean-tri-label">Right</div>
        </div>
      </div>
    </div>`;
}

// ── Beyond the Radius (blindspot) card ──────────────────────────────

function buildBlindspotCard(allVisits) {
  const blindspots = computeBlindspots(allVisits, outlets);

  if (blindspots.severity === "none") return "";

  let gapsHTML = "";

  if (blindspots.missingLeanings.length > 0) {
    const pills = blindspots.missingLeanings.map(l => `<span class="gap-pill">${l}</span>`).join("");
    gapsHTML += `<div class="gap-group"><div class="gap-group-title">Unread leanings</div><div class="gap-pills">${pills}</div></div>`;
  }

  if (blindspots.missingTypes.length > 0) {
    const pills = blindspots.missingTypes.map(t => `<span class="gap-pill">${t}</span>`).join("");
    gapsHTML += `<div class="gap-group"><div class="gap-group-title">Unread outlet types</div><div class="gap-pills">${pills}</div></div>`;
  }

  if (blindspots.missingTopics.length > 0) {
    const pills = blindspots.missingTopics.map(t => `<span class="gap-pill">${t}</span>`).join("");
    gapsHTML += `<div class="gap-group"><div class="gap-group-title">Unexplored topics</div><div class="gap-pills">${pills}</div></div>`;
  }

  let suggestionsHTML = "";
  for (const s of blindspots.suggestions) {
    suggestionsHTML += `
      <div class="suggestion-card">
        <div class="suggestion-name">${s.name}</div>
        <div class="suggestion-meta">${s.leaning} · ${s.type} · ${s.topic}</div>
        <div class="suggestion-reason">${s.reason}</div>
      </div>`;
  }

  const sevClass = `severity-${blindspots.severity}`;

  return `
    <div class="card blindspot-card">
      <div class="card-title">
        <span class="blindspot-icon"></span>
        Beyond the Radius
        <span class="blindspot-severity ${sevClass}">${blindspots.severity} gaps</span>
      </div>
      <div class="blindspot-gaps">${gapsHTML}</div>
      ${suggestionsHTML ? `<div class="blindspot-suggestions">${suggestionsHTML}</div>` : ""}
    </div>`;
}

// ── Outlet visit bars ───────────────────────────────────────────────

function buildOutletBars(allVisits) {
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const outletCounts = {};
  const outletNames = {};
  const outletLeanings = {};

  for (const v of allVisits) {
    if (v.timestamp < sevenDaysAgo) continue;
    outletCounts[v.domain] = (outletCounts[v.domain] || 0) + 1;
    outletNames[v.domain] = v.outletName;
    outletLeanings[v.domain] = v.leaning;
  }

  const sorted = Object.entries(outletCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([domain, visits]) => ({ domain, name: outletNames[domain], visits, leaning: outletLeanings[domain] }));

  if (sorted.length === 0) return "";

  const maxVisits = Math.max(...sorted.map(o => o.visits), 1);
  let html = '<div class="outlet-list">';
  sorted.forEach((o, i) => {
    const pct = (o.visits / maxVisits) * 100;
    const colors = ["#588157", "#344E41", "#A3B18A", "#6b6b6b", "#999"];
    html += `
      <div class="outlet-row">
        <span class="outlet-name">${o.name}</span>
        <div class="outlet-bar-track">
          <div class="outlet-bar-fill" style="width:${pct}%;background:${colors[i % colors.length]}">${o.visits}</div>
        </div>
        <span class="outlet-lean-tag">${o.leaning}</span>
      </div>`;
  });
  html += "</div>";
  return html;
}

// ── History ─────────────────────────────────────────────────────────

function computeLastWeekScore(allVisits) {
  const now = Date.now();
  const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const twoWeeksAgo = now - 14 * 24 * 60 * 60 * 1000;
  const lastWeekVisits = allVisits.filter(v => v.timestamp >= twoWeeksAgo && v.timestamp < oneWeekAgo);
  if (lastWeekVisits.length === 0) return null;
  return computeScore(lastWeekVisits, { preFiltered: true });
}

function buildHistoryCard(scores, allVisits) {
  const lastWeek = computeLastWeekScore(allVisits);

  if (lastWeek) {
    const delta = scores.overallScore - lastWeek.overallScore;
    const deltaClass = delta >= 0 ? "delta-positive" : "delta-negative";
    const deltaSign = delta >= 0 ? "+" : "";
    return `
      <div class="card history-card">
        <div class="card-title">Your History</div>
        <div class="history-compare">
          <div class="history-block"><div class="history-period">Last week</div><div class="history-value">${lastWeek.overallScore}</div></div>
          <div class="history-arrow">→</div>
          <div class="history-block"><div class="history-period">This week</div><div class="history-value">${scores.overallScore}</div></div>
        </div>
        <div class="history-delta ${deltaClass}">${deltaSign}${delta} points</div>
      </div>`;
  }

  return `
    <div class="card history-card">
      <div class="card-title">Your History</div>
      <div class="history-compare">
        <div class="history-block"><div class="history-period">Last week</div><div class="history-value" style="opacity:0.2">—</div></div>
        <div class="history-arrow">→</div>
        <div class="history-block"><div class="history-period">This week</div><div class="history-value">${scores.overallScore}</div></div>
      </div>
      <div class="history-delta">Keep reading to build your history</div>
    </div>`;
}

// ── Algorithm Exposure Transparency ──────────────────────────────────

const SELECTION_COLORS = {
  algorithmic_prediction: "#344E41",
  intentional_diversification: "#588157",
  user_direct_search: "#A3B18A",
  external_share: "#DAD7CD",
};

const SELECTION_LABELS = {
  algorithmic_prediction: "Algorithmic",
  intentional_diversification: "Diversified",
  user_direct_search: "Direct Search",
  external_share: "Shared",
};

const ORIGIN_COLORS = {
  human_written: "#344E41",
  ai_generated: "#A3B18A",
  hybrid: "#DAD7CD",
};

const ORIGIN_LABELS = {
  human_written: "Human-written",
  ai_generated: "AI-generated",
  hybrid: "Hybrid",
};

const REASON_TOOLTIPS = {
  algorithmic_prediction: "Content selected based on behavioral modeling and editorial algorithms",
  intentional_diversification: "Content injected to expand your viewpoint exposure",
  user_direct_search: "Content you found through a search engine query",
  external_share: "Content shared to you via social media or messaging",
};

const ORIGIN_TOOLTIPS = {
  human_written: "Content produced by human journalists",
  ai_generated: "Content substantially produced by generative AI models",
  hybrid: "Content using a mix of human and AI-assisted production",
};

function buildStackedBar(segments, colors, labels, tooltips) {
  const total = segments.reduce((s, v) => s + v.pct, 0);
  if (total === 0) return { bar: "", legend: "" };

  let barHTML = '<div class="stacked-bar-container">';
  let legendHTML = '<div class="stacked-bar-legend">';

  for (const seg of segments) {
    if (seg.pct === 0) continue;
    const tip = tooltips[seg.key] || "";
    barHTML += `<div class="stacked-bar-segment" style="flex-basis:${seg.pct}%;background:${colors[seg.key]}" data-tooltip="${tip}">${seg.pct > 8 ? seg.pct + "%" : ""}</div>`;
  }
  barHTML += "</div>";

  for (const seg of segments) {
    legendHTML += `
      <div class="stacked-bar-legend-item">
        <span class="stacked-bar-legend-dot" style="background:${colors[seg.key]}"></span>
        ${labels[seg.key]}
        <span class="stacked-bar-legend-pct">${seg.pct}%</span>
      </div>`;
  }
  legendHTML += "</div>";

  return { bar: barHTML, legend: legendHTML };
}

function buildExposureCard(exposureRecords) {
  const metrics = computeExposureMetrics(exposureRecords);
  const velocity = computeReinforcementVelocity(exposureRecords);
  const warnings = checkWarnings(metrics);

  if (metrics.total === 0) {
    return `
      <div class="card exposure-card">
        <div class="card-title">Algorithm Exposure Transparency</div>
        <div class="exposure-intro">As you browse news, Radius will track how content reaches you — whether it's algorithmically selected, intentionally diversified, directly searched, or shared by others. This section will populate as you read.</div>
      </div>`;
  }

  const selectionSegments = [
    { key: "algorithmic_prediction", pct: metrics.algorithmic_percentage },
    { key: "intentional_diversification", pct: metrics.diversified_percentage },
    { key: "user_direct_search", pct: metrics.direct_search_percentage },
    { key: "external_share", pct: metrics.external_share_percentage },
  ];

  const originSegments = [
    { key: "human_written", pct: metrics.human_written_percentage },
    { key: "ai_generated", pct: metrics.ai_generated_percentage },
    { key: "hybrid", pct: metrics.hybrid_percentage },
  ];

  const selection = buildStackedBar(selectionSegments, SELECTION_COLORS, SELECTION_LABELS, REASON_TOOLTIPS);
  const origin = buildStackedBar(originSegments, ORIGIN_COLORS, ORIGIN_LABELS, ORIGIN_TOOLTIPS);

  let warningsHTML = "";
  if (warnings.length > 0) {
    warningsHTML = '<div class="exposure-warnings">';
    for (const w of warnings) {
      warningsHTML += `
        <div class="exposure-warning">
          <svg class="warning-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M8 1L1 14h14L8 1z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
            <path d="M8 6v4M8 11.5v.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
          </svg>
          <div>
            <div class="warning-text"><strong>${w.message}</strong></div>
            <div class="warning-detail">${w.detail}</div>
          </div>
        </div>`;
    }
    warningsHTML += "</div>";
  }

  let velocityHTML = "";
  if (velocity.trend !== "insufficient_data") {
    const trendClass = velocity.trend === "increasing" ? "velocity-increasing"
                     : velocity.trend === "decreasing" ? "velocity-decreasing"
                     : "velocity-stable";
    const trendLabel = velocity.trend === "increasing" ? "Tightening"
                     : velocity.trend === "decreasing" ? "Breaking out"
                     : "Stable";
    const sign = velocity.velocity >= 0 ? "+" : "";
    velocityHTML = `
      <div class="velocity-strip">
        <span class="velocity-label">Reinforcement Velocity</span>
        <span class="velocity-value">${sign}${velocity.velocity}%</span>
        <span class="velocity-trend ${trendClass}">${trendLabel}</span>
        <span class="velocity-label" style="margin-left:auto">Last week ${velocity.lastWeek}% → This week ${velocity.thisWeek}%</span>
      </div>`;
  }

  let articlesPreview = "";
  if (metrics.recentRecords.length > 0) {
    articlesPreview = `<button class="explain-feed-btn" id="explainFeedBtn">Explain My Feed</button>`;
  }

  return `
    <div class="card exposure-card">
      <div class="card-title">Algorithm Exposure Transparency</div>
      <div class="exposure-intro">How your news reaches you this week — making invisible AI filtering visible.</div>
      ${warningsHTML}
      <div class="exposure-bar-group">
        <div class="exposure-section-label">Content Selection</div>
        ${selection.bar}
        ${selection.legend}
      </div>
      <div class="exposure-bar-group">
        <div class="exposure-section-label">Content Origin</div>
        ${origin.bar}
        ${origin.legend}
      </div>
      ${velocityHTML}
      ${articlesPreview}
    </div>`;
}

function buildExposureModal(exposureRecords) {
  const metrics = computeExposureMetrics(exposureRecords);
  if (metrics.recentRecords.length === 0) return "";

  let listHTML = "";
  metrics.recentRecords.forEach((r, i) => {
    const date = new Date(r.timestamp);
    const timeStr = date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    const reasonLabel = SELECTION_LABELS[r.selection_reason] || r.selection_reason;
    const originLabel = ORIGIN_LABELS[r.content_origin] || r.content_origin;

    listHTML += `
      <div class="feed-article">
        <div class="feed-article-number">${i + 1}</div>
        <div class="feed-article-info">
          <div class="feed-article-source">${r.source_name || r.source}</div>
          <div class="feed-article-meta">${r.topic} · ${r.political_lean} · ${originLabel} · ${timeStr}</div>
          <span class="feed-article-reason reason-${r.selection_reason}">${reasonLabel}</span>
          ${r.prediction_basis ? `<div class="feed-article-basis">${r.prediction_basis}</div>` : ""}
        </div>
      </div>`;
  });

  return `
    <div class="exposure-modal-overlay" id="exposureModal">
      <div class="exposure-modal">
        <div class="exposure-modal-header">
          <span class="exposure-modal-title">Explain My Feed</span>
          <button class="exposure-modal-close" id="exposureModalClose">&times;</button>
        </div>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:16px;">Your last ${metrics.recentRecords.length} articles and why they appeared in your feed.</p>
        <div class="feed-article-list">${listHTML}</div>
      </div>
    </div>`;
}

function attachExposureListeners() {
  const btn = document.getElementById("explainFeedBtn");
  const modal = document.getElementById("exposureModal");
  const close = document.getElementById("exposureModalClose");
  if (!btn || !modal) return;

  btn.addEventListener("click", () => modal.classList.add("is-open"));
  close?.addEventListener("click", () => modal.classList.remove("is-open"));
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.remove("is-open");
  });
}

// ── Render ───────────────────────────────────────────────────────────

function render(allVisits) {
  const scores = computeScore(allVisits);
  const dashboard = document.getElementById("dashboard");
  const headerScore = document.getElementById("headerScore");

  headerScore.innerHTML = `
    <span class="header-score-number">${scores.overallScore}</span>
    <span class="header-score-label">this week</span>`;

  if (scores.totalArticles === 0) {
    dashboard.innerHTML = `
      <div class="empty-state">
        <div class="empty-rings">
          <svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
            <circle cx="60" cy="60" r="50" fill="none" stroke="#344E41" stroke-width="5" stroke-dasharray="200" stroke-dashoffset="50" stroke-linecap="round"/>
            <circle cx="60" cy="60" r="38" fill="none" stroke="#588157" stroke-width="5" stroke-dasharray="150" stroke-dashoffset="40" stroke-linecap="round"/>
            <circle cx="60" cy="60" r="26" fill="none" stroke="#A3B18A" stroke-width="5" stroke-dasharray="100" stroke-dashoffset="30" stroke-linecap="round"/>
            <circle cx="60" cy="60" r="14" fill="none" stroke="#DAD7CD" stroke-width="5" stroke-dasharray="50" stroke-dashoffset="15" stroke-linecap="round"/>
          </svg>
        </div>
        <h2>Welcome to Radius</h2>
        <p>Start reading news from any of our 35 tracked outlets and your diversity score will appear here. We measure your reading across the full political spectrum, multiple outlet types, and topic categories.</p>
      </div>`;
    return;
  }

  const summary = generateSummary(scores, outlets, allVisits);
  const ringsSVG = buildRingsSVG(scores);

  let legendHTML = "";
  for (let i = 3; i >= 0; i--) {
    const score = scores[DIMENSION_KEYS[i]];
    legendHTML += `
      <div class="legend-row">
        <span class="legend-left">
          <span class="legend-dot" style="background:${RING_COLORS[i]}"></span>
          <span class="legend-name">${DIMENSION_LABELS[i]}</span>
        </span>
        <div class="legend-bar-track">
          <div class="legend-bar-fill" style="width:${score}%;background:${RING_COLORS[i]}"></div>
        </div>
        <span class="legend-score">${score}</span>
      </div>`;
  }

  const leanCardHTML = buildLeanCard(scores);
  const blindspotCardHTML = buildBlindspotCard(allVisits);
  const outletBarsHTML = buildOutletBars(allVisits);
  const historyHTML = buildHistoryCard(scores, allVisits);

  // Build most-read list
  let mostReadHTML = "";
  if (scores.topOutlets && scores.topOutlets.length > 0) {
    mostReadHTML = scores.topOutlets.map((o, i) => {
      const outlet = outletMap.get(o.domain || "");
      const lean = outlet ? outlet.leaning : "";
      return `
        <div class="most-read-item">
          <span class="most-read-rank">${i + 1}</span>
          <span class="most-read-name">${o.name}</span>
          <span class="most-read-count">${o.visits}</span>
          ${lean ? `<span class="most-read-lean">${lean}</span>` : ""}
        </div>`;
    }).join("");
  } else {
    mostReadHTML = '<div class="gemini-error">No outlets tracked yet this week.</div>';
  }

  // Count topics covered
  const topicSet = new Set();
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  for (const v of allVisits) {
    if (v.timestamp >= sevenDaysAgo && v.topic) topicSet.add(v.topic);
  }

  // Lean label
  const lean = scores.leanDistribution;
  const leanLabel = lean ? lean.leanLabel : "—";

  dashboard.innerHTML = `
    <div class="card score-card">
      <div class="card-title">Radius Score</div>
      <div class="score-big">${scores.overallScore}</div>
      <div class="score-subtitle">Your news diversity this week</div>
      <div class="score-stats">
        <div class="score-stat">
          <div class="score-stat-value">${scores.totalArticles}</div>
          <div class="score-stat-label">Articles</div>
        </div>
        <div class="score-stat">
          <div class="score-stat-value">${scores.uniqueOutlets}</div>
          <div class="score-stat-label">Outlets</div>
        </div>
      </div>
      <div class="score-extra-stats">
        <div class="score-stat">
          <div class="score-stat-value">${topicSet.size}</div>
          <div class="score-stat-label">Topics Covered</div>
        </div>
        <div class="score-stat">
          <div class="score-stat-value">${leanLabel}</div>
          <div class="score-stat-label">Average Lean</div>
        </div>
      </div>
    </div>

    <div class="card rings-legend-card">
      <div class="card-title">Diversity Breakdown</div>
      <div class="rings-wrapper">${ringsSVG}</div>
      <div class="ring-legend">${legendHTML}</div>
    </div>

    <div class="card summary-card">
      <div class="card-title">Recommended Reading</div>
      <div id="geminiRecs" class="gemini-recs">
        <div class="gemini-loading">Generating personalised recommendations...</div>
      </div>
    </div>

    ${leanCardHTML}

    <div class="card stats-card">
      <div class="card-title">Most Read This Week</div>
      <div class="most-read-list">${mostReadHTML}</div>
    </div>

    ${blindspotCardHTML}

    <div class="card chart-card">
      <div class="card-title">Visits by Outlet</div>
      ${outletBarsHTML}
    </div>

    ${historyHTML}`;

  // Append exposure card at the bottom
  const exposureHTML = buildExposureCard(window._radiusExposure || []);
  const modalHTML = buildExposureModal(window._radiusExposure || []);

  dashboard.insertAdjacentHTML("beforeend", exposureHTML);
  document.body.insertAdjacentHTML("beforeend", modalHTML);
  attachExposureListeners();

  // Fetch Gemini recommendations async
  loadGeminiRecommendations(scores, allVisits);
}

async function loadGeminiRecommendations(scores, allVisits) {
  const container = document.getElementById("geminiRecs");
  if (!container) return;

  try {
    const recs = await getPersonalizedRecommendations(scores, allVisits);

    if (!recs || recs.length === 0) {
      container.innerHTML = '<div class="gemini-error">No recommendations available right now.</div>';
      return;
    }

    container.innerHTML = recs.map(r => `
      <a href="${r.url}" target="_blank" rel="noopener" class="gemini-rec">
        <div class="gemini-rec-title">${r.title}</div>
        <div class="gemini-rec-meta">${r.outlet}${r.topic ? " · " + r.topic : ""}</div>
        <div class="gemini-rec-reason">${r.reason}</div>
      </a>`).join("");
  } catch (e) {
    console.error("[Radius] Gemini recommendations failed:", e);
    const summary = generateSummary(scores, outlets, allVisits);
    container.innerHTML = `<div class="summary-text">${summary}</div>`;
  }
}

// ── Backfill: generate exposure records from visits that lack them ──

function backfillExposure(visits, existingExposure) {
  const existingIds = new Set(existingExposure.map(e => e.content_id));
  const generated = [...existingExposure];
  let added = 0;

  for (const v of visits) {
    const id = `${v.domain}-${v.timestamp}`;
    if (existingIds.has(id)) continue;

    const outlet = outletMap.get(v.domain);
    if (!outlet) continue;

    generated.push({
      content_id: id,
      source: v.domain,
      source_name: v.outletName || outlet.name,
      topic: v.topic || outlet.topic,
      political_lean: v.leaning || outlet.leaning,
      selection_reason: "algorithmic_prediction",
      content_origin: "human_written",
      confidence_score: 0.85,
      timestamp: v.timestamp,
      prediction_basis: "Feed-based browsing — content order determined by editorial or algorithmic ranking",
    });
    added++;
  }

  if (added > 0) {
    chrome.storage.local.set({ radius_exposure: generated });
  }
  return generated;
}

// ── Init ────────────────────────────────────────────────────────────

chrome.storage.local.get(["radius_visits", "radius_exposure"], (result) => {
  const visits = result.radius_visits || [];
  const rawExposure = result.radius_exposure || [];

  const exposure = backfillExposure(visits, rawExposure);
  window._radiusExposure = exposure;

  render(visits);
});
