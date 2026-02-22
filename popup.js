import { computeScore, getNudge } from "./scoring.js";
import { computeExposureMetrics } from "./exposure.js";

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

const LEAN_COLORS = ["#04BADE", "#04BADE", "#5DAFCC", "#9A9A9A", "#E08878", "#FF6961", "#FF6961"];

// ── Theme toggle ────────────────────────────────────────────────────

document.getElementById("themeToggle").addEventListener("click", () => {
  document.documentElement.classList.toggle("dark");
  const isDark = document.documentElement.classList.contains("dark");
  localStorage.setItem("radius_theme", isDark ? "dark" : "light");
});

// ── SVG rings (no score inside) ─────────────────────────────────────

function buildRingsSVG(scores, size = 180) {
  const cx = size / 2;
  const cy = size / 2;
  const strokeWidth = 10;
  const gap = 4;
  const startAngle = 210;

  const isDark = document.documentElement.classList.contains("dark");
  const trackColor = isDark ? "#2a2a2a" : "#e8e6e1";

  let svg = `<svg viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">`;

  for (let i = 0; i < 4; i++) {
    const score = scores[DIMENSION_KEYS[i]];
    const radius = 25 + i * (strokeWidth + gap);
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

function buildLeanMini(scores) {
  const lean = scores.leanDistribution;
  if (!lean) return "";

  const ALL_LEANINGS = ["far-left", "left", "centre-left", "centre", "centre-right", "right", "far-right"];

  let segmentsHTML = "";
  ALL_LEANINGS.forEach((l, i) => {
    const d = lean.distribution.find(x => x.leaning === l);
    const pct = d ? d.percent : 0;
    const flex = pct > 0 ? pct : 0.5;
    const opacity = pct > 0 ? 1 : 0.15;
    segmentsHTML += `<div class="lean-mini-segment" style="flex:${flex};background:${LEAN_COLORS[i]};opacity:${opacity}"></div>`;
  });

  return `
    <div class="lean-mini">
      <div class="lean-mini-title">Political Lean</div>
      <div class="lean-mini-bar">${segmentsHTML}</div>
      <div class="lean-mini-labels">
        <span class="lean-mini-label-text">Left</span>
        <span class="lean-mini-label-text">Centre</span>
        <span class="lean-mini-label-text">Right</span>
      </div>
      <div class="lean-mini-indicator">
        <span class="lean-mini-result">${lean.leanLabel}</span>
      </div>
    </div>`;
}

function buildExposureMini(exposureRecords) {
  const metrics = computeExposureMetrics(exposureRecords);
  if (metrics.total === 0) return "";

  const segments = [
    { pct: metrics.algorithmic_percentage, color: "#344E41", label: "Algo" },
    { pct: metrics.diversified_percentage, color: "#588157", label: "Diverse" },
    { pct: metrics.direct_search_percentage, color: "#A3B18A", label: "Search" },
    { pct: metrics.external_share_percentage, color: "#DAD7CD", label: "Shared" },
  ];

  let barHTML = "";
  for (const s of segments) {
    if (s.pct === 0) continue;
    barHTML += `<div class="exposure-mini-segment" style="flex:${s.pct};background:${s.color}"></div>`;
  }

  return `
    <div class="exposure-mini">
      <div class="exposure-mini-title">Algorithm Exposure</div>
      <div class="exposure-mini-bar">${barHTML}</div>
      <div class="exposure-mini-labels">
        <span class="exposure-mini-label">Algorithmic</span>
        <span class="exposure-mini-label">Direct</span>
      </div>
      <div class="exposure-mini-stat"><strong>${metrics.algorithmic_percentage}%</strong> algorithmically selected · <strong>${metrics.ai_generated_percentage}%</strong> AI content</div>
    </div>`;
}

function render(scores) {
  const content = document.getElementById("content");

  if (scores.totalArticles === 0) {
    content.innerHTML = `
      <div class="empty-state">
        <p>No news articles tracked yet this week.<br/>Browse your favourite news sites and your Radius score will appear here.</p>
      </div>
      <a class="dashboard-link" id="dashLink">View full dashboard</a>`;
    setupDashLink();
    return;
  }

  const ringsSVG = buildRingsSVG(scores);
  const nudge = getNudge(scores);
  const leanHTML = buildLeanMini(scores);

  let pillsHTML = "";
  for (const o of scores.topOutlets) {
    pillsHTML += `<span class="pill">${o.name}<span class="count">${o.visits}</span></span>`;
  }

  let legendHTML = "";
  for (let i = 3; i >= 0; i--) {
    legendHTML += `
      <div class="legend-row">
        <span class="legend-left">
          <span class="legend-dot" style="background:${RING_COLORS[i]}"></span>
          <span class="legend-name">${DIMENSION_LABELS[i]}</span>
        </span>
        <span class="legend-score">${scores[DIMENSION_KEYS[i]]}</span>
      </div>`;
  }

  const exposureMini = buildExposureMini(window._popupExposure || []);

  content.innerHTML = `
    <div class="score-block">
      <div class="score-number">${scores.overallScore}</div>
      <div class="score-label">Your news radius this week</div>
    </div>
    <div class="rings-container">${ringsSVG}</div>
    <div class="ring-legend">${legendHTML}</div>
    ${leanHTML}
    ${exposureMini}
    <div class="top-outlets">${pillsHTML}</div>
    <p class="nudge">${nudge}</p>
    <a class="dashboard-link" id="dashLink">View full dashboard →</a>`;

  setupDashLink();
}

function setupDashLink() {
  const link = document.getElementById("dashLink");
  if (link) {
    link.addEventListener("click", () => {
      chrome.tabs.create({ url: chrome.runtime.getURL("newtab.html") });
    });
  }
}

// ── Init ────────────────────────────────────────────────────────────

chrome.storage.local.get(["radius_visits", "radius_exposure"], (result) => {
  const visits = result.radius_visits || [];
  window._popupExposure = result.radius_exposure || [];
  const scores = computeScore(visits);
  render(scores);
});
