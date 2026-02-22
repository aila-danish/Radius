/**
 * Radius — Overlay UI Renderer
 *
 * Builds and manages the floating analysis panel.
 * Tabs: Ideology | Framing | Evidence | Narrative | Context | Transparency
 *
 * Exposes via window.RadiusOverlay.
 */

window.RadiusOverlay = (() => {
  let panel = null;
  let currentTab = "ideology";
  let analysisResult = null;

  const TABS = [
    { id: "ideology",     label: "Ideology" },
    { id: "framing",      label: "Framing" },
    { id: "evidence",     label: "Evidence" },
    { id: "narrative",    label: "Narrative" },
    { id: "context",      label: "Context" },
    { id: "transparency", label: "Transparency" },
  ];

  // ── Create the panel DOM ──────────────────────────────────────────

  function create(result) {
    if (!result || !result.ideology) {
      console.error("[Radius] Invalid analysis result — cannot render overlay");
      return;
    }

    analysisResult = result;

    if (panel) panel.remove();

    panel = document.createElement("div");
    panel.id = "radius-overlay";
    panel.className = "radius-overlay radius-collapsed";

    // Detect page dark mode
    try {
      const pageBg = getComputedStyle(document.body).backgroundColor;
      if (isDarkColor(pageBg)) panel.classList.add("radius-dark");
    } catch (e) { /* ignore */ }

    panel.innerHTML = buildCollapsedHTML(result);
    document.body.appendChild(panel);
    attachListeners();
  }

  function isDarkColor(color) {
    const m = color.match(/\d+/g);
    if (!m || m.length < 3) return false;
    const lum = (0.299 * +m[0] + 0.587 * +m[1] + 0.114 * +m[2]);
    return lum < 128;
  }

  // ── Collapsed (minimal) view ──────────────────────────────────────

  function buildCollapsedHTML(r) {
    const ideo = r.ideology;
    const leanColor = ideo.avgPosition < -0.15 ? "#4a7abc"
                    : ideo.avgPosition > 0.15  ? "#bc4a4a"
                    : "#6b6b6b";

    return `
      <div class="radius-collapsed-bar" id="radiusToggle">
        <svg class="radius-logo-icon" viewBox="0 0 24 24" width="18" height="18">
          <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/>
          <circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/>
          <circle cx="12" cy="12" r="2" fill="currentColor"/>
        </svg>
        <span class="radius-collapsed-label">Radius</span>
        <span class="radius-collapsed-lean" style="color:${leanColor}">${ideo.leanSummary}</span>
        <span class="radius-collapsed-conf">${Math.round(ideo.confidence * 100)}%</span>
        <svg class="radius-expand-icon" viewBox="0 0 16 16" width="14" height="14">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </div>`;
  }

  // ── Expanded view ─────────────────────────────────────────────────

  function buildExpandedHTML(r) {
    let tabsHTML = '<div class="radius-tabs">';
    for (const t of TABS) {
      const active = t.id === currentTab ? " radius-tab-active" : "";
      tabsHTML += `<button class="radius-tab${active}" data-tab="${t.id}">${t.label}</button>`;
    }
    tabsHTML += "</div>";

    return `
      <div class="radius-expanded-header">
        <div class="radius-header-left">
          <svg class="radius-logo-icon" viewBox="0 0 24 24" width="16" height="16">
            <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/>
            <circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/>
            <circle cx="12" cy="12" r="2" fill="currentColor"/>
          </svg>
          <span class="radius-header-title">Radius Analysis</span>
        </div>
        <div class="radius-header-right">
          <button class="radius-theme-btn" id="radiusThemeBtn" title="Toggle theme">
            <svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="3.5" stroke="currentColor" fill="none" stroke-width="1.3"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.05 3.05l1.41 1.41M11.54 11.54l1.41 1.41M3.05 12.95l1.41-1.41M11.54 4.46l1.41-1.41" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
          </button>
          <button class="radius-close-btn" id="radiusClose" title="Collapse">&times;</button>
        </div>
      </div>
      ${tabsHTML}
      <div class="radius-tab-content" id="radiusContent">
        ${buildTabContent(currentTab, r)}
      </div>
      <div class="radius-footer">
        <span class="radius-footer-note">Heuristic analysis · ${r.meta.wordCount.toLocaleString()} words · Confidence varies by metric</span>
      </div>`;
  }

  // ── Tab content builders ──────────────────────────────────────────

  function buildTabContent(tabId, r) {
    switch (tabId) {
      case "ideology":     return buildIdeologyTab(r);
      case "framing":      return buildFramingTab(r);
      case "evidence":     return buildEvidenceTab(r);
      case "narrative":    return buildNarrativeTab(r);
      case "context":      return buildContextTab(r);
      case "transparency": return buildTransparencyTab(r);
      default: return "";
    }
  }

  // ── Ideology tab ──────────────────────────────────────────────────

  function buildIdeologyTab(r) {
    const ideo = r.ideology;

    // Build radar chart as SVG
    const radarSVG = buildRadarChart(ideo.axes);

    let axesHTML = "";
    for (const [, axis] of Object.entries(ideo.axes)) {
      const pct = ((axis.position + 1) / 2) * 100;
      const barLeft = Math.min(pct, 50);
      const barWidth = Math.abs(pct - 50);
      const direction = pct < 50 ? "left" : "right";
      axesHTML += `
        <div class="radius-axis-row">
          <div class="radius-axis-label">${axis.label}</div>
          <div class="radius-axis-poles">
            <span class="radius-pole-label">${axis.poleA}</span>
            <div class="radius-axis-track">
              <div class="radius-axis-fill radius-axis-${direction}" style="left:${barLeft}%;width:${barWidth}%"></div>
              <div class="radius-axis-center"></div>
            </div>
            <span class="radius-pole-label">${axis.poleB}</span>
          </div>
          <div class="radius-axis-meta">Intensity: ${Math.round(axis.intensity * 100)}% · ${axis.total} signals</div>
        </div>`;
    }

    const leanColor = ideo.avgPosition < -0.15 ? "#4a7abc"
                    : ideo.avgPosition > 0.15  ? "#bc4a4a"
                    : "#6b6b6b";

    return `
      <div class="radius-section">
        <div class="radius-ideo-summary">
          <div class="radius-ideo-lean" style="color:${leanColor}">${ideo.leanSummary}</div>
          <div class="radius-ideo-conf">Confidence: ${Math.round(ideo.confidence * 100)}%</div>
          <div class="radius-ideo-dist">Distance from centre: ${ideo.distanceFromCenter}</div>
        </div>
        ${radarSVG}
        <div class="radius-axes-list">${axesHTML}</div>
        <div class="radius-opinion-bar">
          <div class="radius-opinion-label">Opinion vs Factual Tone</div>
          <div class="radius-opinion-track">
            <div class="radius-opinion-fill" style="width:${r.framing.opinionPercent}%"></div>
          </div>
          <div class="radius-opinion-labels">
            <span>Opinion ${r.framing.opinionPercent}%</span>
            <span>Factual ${r.framing.factualPercent}%</span>
          </div>
        </div>
      </div>`;
  }

  function buildRadarChart(axes) {
    const size = 180;
    const cx = size / 2;
    const cy = size / 2;
    const maxR = 70;
    const keys = Object.keys(axes);
    const n = keys.length;

    let gridHTML = "";
    for (let ring = 1; ring <= 4; ring++) {
      const r = (ring / 4) * maxR;
      let points = "";
      for (let i = 0; i < n; i++) {
        const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
        points += `${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)} `;
      }
      gridHTML += `<polygon points="${points.trim()}" fill="none" stroke="var(--radius-border)" stroke-width="0.5"/>`;
    }

    // Axis lines and labels
    let axisLines = "";
    let labels = "";
    for (let i = 0; i < n; i++) {
      const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
      const x = cx + maxR * Math.cos(angle);
      const y = cy + maxR * Math.sin(angle);
      axisLines += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--radius-border)" stroke-width="0.5"/>`;

      const lx = cx + (maxR + 14) * Math.cos(angle);
      const ly = cy + (maxR + 14) * Math.sin(angle);
      const anchor = lx < cx - 5 ? "end" : lx > cx + 5 ? "start" : "middle";
      labels += `<text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="middle" fill="var(--radius-text-muted)" font-size="9" font-family="system-ui">${axes[keys[i]].label.split(" ")[0]}</text>`;
    }

    // Data polygon
    let dataPoints = "";
    for (let i = 0; i < n; i++) {
      const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
      const val = (Math.abs(axes[keys[i]].position) * 0.7 + axes[keys[i]].intensity * 0.3);
      const r = Math.max(val, 0.05) * maxR;
      dataPoints += `${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)} `;
    }

    return `
      <div class="radius-radar-wrap">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="radius-radar">
          ${gridHTML}
          ${axisLines}
          <polygon points="${dataPoints.trim()}" fill="rgba(88,129,87,0.2)" stroke="#588157" stroke-width="1.5"/>
          ${labels}
        </svg>
      </div>`;
  }

  // ── Framing tab ───────────────────────────────────────────────────

  function buildFramingTab(r) {
    const fr = r.framing;

    let tonesHTML = "";
    const sortedTones = Object.entries(fr.tones)
      .sort((a, b) => b[1].count - a[1].count);

    for (const [, tone] of sortedTones) {
      tonesHTML += `
        <div class="radius-tone-row">
          <span class="radius-tone-label">${tone.label}</span>
          <div class="radius-tone-track">
            <div class="radius-tone-fill" style="width:${tone.intensity}%;background:${tone.color}"></div>
          </div>
          <span class="radius-tone-count">${tone.count}</span>
        </div>`;
    }

    let moralHTML = "";
    const sortedMoral = Object.entries(fr.moralFoundations)
      .sort((a, b) => b[1].count - a[1].count);

    for (const [, foundation] of sortedMoral) {
      if (foundation.count === 0) continue;
      moralHTML += `
        <div class="radius-moral-tag" style="border-color:${foundation.color}">
          <span class="radius-moral-dot" style="background:${foundation.color}"></span>
          ${foundation.label}
          <span class="radius-moral-count">${foundation.count}</span>
        </div>`;
    }

    return `
      <div class="radius-section">
        <div class="radius-metric-header">
          <span class="radius-metric-title">Emotional Intensity</span>
          <span class="radius-metric-value">${fr.emotionalIntensity}%</span>
        </div>
        <div class="radius-intensity-track">
          <div class="radius-intensity-fill" style="width:${fr.emotionalIntensity}%"></div>
        </div>
        <div class="radius-dominant">Dominant tone: <strong>${fr.dominantTone}</strong></div>

        <div class="radius-sub-title">Tone Breakdown</div>
        ${tonesHTML}

        <div class="radius-sub-title">Certainty Language</div>
        <div class="radius-certainty-row">
          <div class="radius-certainty-block">
            <div class="radius-certainty-val">${fr.highCertaintyCount}</div>
            <div class="radius-certainty-label">Absolutist phrases</div>
          </div>
          <div class="radius-certainty-block">
            <div class="radius-certainty-val">${fr.hedgingCount}</div>
            <div class="radius-certainty-label">Hedging phrases</div>
          </div>
          <div class="radius-certainty-block">
            <div class="radius-certainty-val">${fr.certaintyScore}%</div>
            <div class="radius-certainty-label">Certainty score</div>
          </div>
        </div>

        <div class="radius-sub-title">Moral Foundations</div>
        <div class="radius-moral-tags">${moralHTML || '<span class="radius-muted">None strongly detected</span>'}</div>
        <div class="radius-dominant">Dominant: <strong>${fr.dominantMoral}</strong></div>
      </div>`;
  }

  // ── Evidence tab ──────────────────────────────────────────────────

  function buildEvidenceTab(r) {
    const ev = r.evidence;

    const strengthColor = ev.argumentStrength >= 60 ? "#588157"
                        : ev.argumentStrength >= 30 ? "#d4a030"
                        : "#b04040";

    let sourcesHTML = "";
    if (ev.namedSources.length > 0) {
      sourcesHTML = ev.namedSources.map(n => `<span class="radius-source-tag">${n}</span>`).join("");
    }

    const metrics = [
      { label: "Named Sources", value: ev.namedSourceCount, icon: "👤" },
      { label: "Anonymous Sources", value: ev.anonymousSourceCount, icon: "🕶" },
      { label: "Data-Backed Claims", value: ev.dataBackedClaims, icon: "📊" },
      { label: "Hyperlinked Refs", value: ev.hyperlinkCount, icon: "🔗" },
      { label: "Direct Quotes", value: ev.quoteCount, icon: "💬" },
      { label: "Primary Sources", value: ev.primarySources, icon: "📍" },
      { label: "Secondary Sources", value: ev.secondarySources, icon: "📰" },
    ];

    let metricsHTML = metrics.map(m => `
      <div class="radius-ev-metric">
        <span class="radius-ev-icon">${m.icon}</span>
        <span class="radius-ev-val">${m.value}</span>
        <span class="radius-ev-label">${m.label}</span>
      </div>`).join("");

    return `
      <div class="radius-section">
        <div class="radius-metric-header">
          <span class="radius-metric-title">Argument Strength</span>
          <span class="radius-metric-value" style="color:${strengthColor}">${ev.argumentStrength}/100</span>
        </div>
        <div class="radius-intensity-track">
          <div class="radius-intensity-fill" style="width:${ev.argumentStrength}%;background:${strengthColor}"></div>
        </div>

        <div class="radius-ev-grid">${metricsHTML}</div>

        <div class="radius-ev-row">
          <span class="radius-ev-row-label">Opposing Viewpoints</span>
          <span class="radius-ev-row-val ${ev.hasOpposingViews ? "radius-ev-yes" : "radius-ev-no"}">${ev.hasOpposingViews ? "Present" : "Not found"}</span>
        </div>
        <div class="radius-ev-row">
          <span class="radius-ev-row-label">Speculation Density</span>
          <span class="radius-ev-row-val">${ev.speculationDensity}%</span>
        </div>
        <div class="radius-ev-row">
          <span class="radius-ev-row-label">Quote Diversity</span>
          <span class="radius-ev-row-val">${ev.quoteDiversity}/100</span>
        </div>

        ${sourcesHTML ? `<div class="radius-sub-title">Named Sources</div><div class="radius-source-tags">${sourcesHTML}</div>` : ""}
      </div>`;
  }

  // ── Narrative Compare tab ─────────────────────────────────────────

  function buildNarrativeTab(r) {
    const reinf = r.reinforcement;

    let alignmentHTML = "";
    if (reinf.hasData) {
      const alignColor = reinf.alignment === "divergent" ? "#588157"
                        : reinf.alignment === "strongly_aligned" ? "#d4a030"
                        : "#6b6b6b";
      alignmentHTML = `
        <div class="radius-reinf-box" style="border-left-color:${alignColor}">
          <div class="radius-reinf-msg">${reinf.message}</div>
          ${reinf.dominantLean ? `<div class="radius-reinf-meta">Your recent pattern: ${reinf.dominantLean} (${reinf.dominantLeanPct}%)</div>` : ""}
        </div>`;
    } else {
      alignmentHTML = `<div class="radius-muted">${reinf.message}</div>`;
    }

    return `
      <div class="radius-section">
        <div class="radius-sub-title">Reinforcement Awareness</div>
        ${alignmentHTML}

        <div class="radius-sub-title" style="margin-top:20px">Compare Coverage</div>
        <div class="radius-compare-desc">Real articles on this topic from outlets with different perspectives.</div>
        <div id="radiusCompareArticles" class="radius-compare-grid">
          <div class="radius-muted" style="grid-column:1/-1;text-align:center;padding:12px 0">Loading articles...</div>
        </div>

        <div class="radius-sub-title" style="margin-top:20px">Reflective Prompts</div>
        <div class="radius-prompts">
          <details class="radius-prompt">
            <summary>What evidence would change your mind?</summary>
            <p>Consider what data, testimony, or argument — if presented — would make you reconsider your current position on this topic.</p>
          </details>
          <details class="radius-prompt">
            <summary>Is the strongest opposing argument represented?</summary>
            <p>Strong journalism steelmans opposing views. Consider whether the counterarguments presented here are the strongest versions or weaker strawmen.</p>
          </details>
          <details class="radius-prompt">
            <summary>Is this descriptive or persuasive writing?</summary>
            <p>Descriptive writing reports what happened. Persuasive writing tries to change how you feel about it. Consider which this article is doing.</p>
          </details>
        </div>
      </div>`;
  }

  // Common words that don't help identify a topic
  const STOP_WORDS = new Set([
    "the", "and", "for", "that", "this", "with", "from", "have", "has",
    "been", "were", "was", "are", "but", "not", "what", "when", "who",
    "how", "why", "will", "would", "could", "should", "about", "into",
    "over", "after", "before", "than", "more", "most", "also", "just",
    "some", "other", "their", "there", "they", "them", "then", "does",
    "says", "said", "report", "reports", "reveals", "shows", "finds",
    "amid", "among", "being", "during", "under", "against", "between",
    "through", "linked", "according", "while", "since", "where", "which",
    "every", "many", "much", "very", "your", "here", "only", "back",
    "like", "make", "made", "take", "taken", "come", "came", "going",
    "want", "need", "know", "think", "look", "give", "each", "tell",
    "told", "could", "still", "even", "well", "gets", "keep", "kept",
    "last", "long", "first", "next", "using", "used", "new", "old",
    "scathing", "breaking", "exclusive", "update", "opinion", "analysis",
  ]);

  function extractTopicFromHeadline(headline) {
    if (!headline) return "";

    const words = headline
      .replace(/[^\w\s'-]/g, "")
      .split(/\s+/)
      .filter(w => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()))
      .map(w => w.replace(/^['"-]+|['"-]+$/g, ""));

    // Take the most meaningful 2-4 words
    const keywords = words.slice(0, Math.min(words.length, 4));
    return keywords.join(" ");
  }

  function buildComparisonLinks(topic) {
    if (!topic) return '<div class="radius-muted">No headline detected for comparison.</div>';

    const encoded = encodeURIComponent(topic);

    const outlets = [
      { name: "The Guardian", search: `https://www.theguardian.com/search?q=${encoded}`, lean: "Left" },
      { name: "BBC News", search: `https://www.bbc.co.uk/search?q=${encoded}`, lean: "Centre" },
      { name: "Reuters", search: `https://www.reuters.com/search/news?query=${encoded}`, lean: "Centre" },
      { name: "The Telegraph", search: `https://www.telegraph.co.uk/search/?queryText=${encoded}`, lean: "Right" },
      { name: "AP News", search: `https://apnews.com/search?q=${encoded}`, lean: "Centre" },
      { name: "Fox News", search: `https://www.foxnews.com/search-results/${encoded}`, lean: "Right" },
      { name: "NPR", search: `https://www.npr.org/search?query=${encoded}`, lean: "Centre-Left" },
      { name: "Al Jazeera", search: `https://www.aljazeera.com/search/${encoded}`, lean: "Centre" },
    ];

    let html = '<div class="radius-compare-grid">';
    for (const o of outlets) {
      const leanColor = o.lean === "Left" || o.lean === "Centre-Left" ? "#4a7abc"
                      : o.lean === "Right" ? "#bc4a4a"
                      : "#6b6b6b";
      html += `
        <a href="${o.search}" target="_blank" rel="noopener" class="radius-compare-link">
          <span class="radius-compare-name">${o.name}</span>
          <span class="radius-compare-lean" style="color:${leanColor}">${o.lean}</span>
        </a>`;
    }
    html += "</div>";
    return html;
  }

  // ── Context Gaps tab ──────────────────────────────────────────────

  function buildContextTab(r) {
    const ctx = r.contextGaps;

    if (ctx.total === 0) {
      return `
        <div class="radius-section">
          <div class="radius-context-clear">
            <div class="radius-context-check">✓</div>
            <div>No significant context gaps detected in this article.</div>
          </div>
        </div>`;
    }

    let gapsHTML = "";
    for (const gap of ctx.gaps) {
      const sevColor = gap.severity === "high" ? "#b04040" : "#d4a030";
      gapsHTML += `
        <div class="radius-context-gap">
          <div class="radius-gap-header">
            <span class="radius-gap-label">${gap.label}</span>
            <span class="radius-gap-severity" style="color:${sevColor}">${gap.severity}</span>
          </div>
          <div class="radius-gap-desc">${gap.description}</div>
          <div class="radius-gap-detail">
            <strong>Why this matters:</strong> When ${gap.label.toLowerCase()} is absent from coverage of this topic, readers may form conclusions without important context that could change their interpretation.
          </div>
          <div class="radius-gap-meta">Topic signals: ${gap.triggerStrength} · Context present: ${gap.contextPresent}</div>
        </div>`;
    }

    // Rhetoric devices
    const rhet = r.rhetoric;
    let rhetHTML = "";
    if (rhet.total > 0) {
      for (const device of rhet.devices) {
        rhetHTML += `
          <div class="radius-rhetoric-tag">
            <span class="radius-rhetoric-name">${device.label}</span>
            <span class="radius-rhetoric-count">&times;${device.count}</span>
            <div class="radius-rhetoric-desc">${device.description}</div>
            ${device.examples.length > 0 ? `<div class="radius-rhetoric-example">"${device.examples[0]}"</div>` : ""}
          </div>`;
      }
    }

    return `
      <div class="radius-section">
        <div class="radius-sub-title">Potential Context Gaps</div>
        ${gapsHTML}

        ${rhetHTML ? `<div class="radius-sub-title" style="margin-top:20px">Rhetorical Devices Detected</div><div class="radius-rhetoric-list">${rhetHTML}</div>` : ""}
      </div>`;
  }

  // ── Transparency tab ──────────────────────────────────────────────

  function buildTransparencyTab(r) {
    const ai = r.aiLikelihood;
    const ideo = r.ideology;

    const aiColor = ai.score >= 60 ? "#b04040" : ai.score >= 30 ? "#d4a030" : "#588157";

    let aiExamples = "";
    if (ai.examples.length > 0) {
      aiExamples = ai.examples.map(e => `<span class="radius-ai-example">"${e}"</span>`).join("");
    }

    return `
      <div class="radius-section">
        <div class="radius-metric-header">
          <span class="radius-metric-title">AI-Generated Likelihood</span>
          <span class="radius-metric-value" style="color:${aiColor}">${ai.score}%</span>
        </div>
        <div class="radius-intensity-track">
          <div class="radius-intensity-fill" style="width:${ai.score}%;background:${aiColor}"></div>
        </div>
        <div class="radius-dominant">${ai.label}</div>
        ${aiExamples ? `<div class="radius-ai-examples">${aiExamples}</div>` : ""}

        <div class="radius-sub-title" style="margin-top:20px">Classification Confidence</div>
        <div class="radius-conf-list">
          <div class="radius-conf-row">
            <span>Ideological positioning</span>
            <span>${Math.round(ideo.confidence * 100)}%</span>
          </div>
          <div class="radius-conf-row">
            <span>Emotional analysis</span>
            <span>${r.framing.emotionalIntensity > 0 ? "75" : "50"}%</span>
          </div>
          <div class="radius-conf-row">
            <span>Evidence quality</span>
            <span>80%</span>
          </div>
          <div class="radius-conf-row">
            <span>AI detection</span>
            <span>${Math.min(50 + ai.patternHits * 10, 85)}%</span>
          </div>
        </div>

        <details class="radius-explain">
          <summary>How does ideological scoring work?</summary>
          <div class="radius-explain-body">
            <p>Radius analyses article text against keyword dictionaries for four ideological axes: Economic (State ↔ Market), Social (Collective ↔ Individual), Institutional Trust (Pro ↔ Anti Establishment), and Globalism (Global ↔ National).</p>
            <p>Each axis scores the balance of keywords associated with each pole. The overall lean is a weighted average across axes. Confidence reflects how many ideological signals were detected relative to article length.</p>
            <p>This is heuristic pattern matching, not AI classification. It identifies language patterns but cannot determine author intent. Use as one signal among many.</p>
          </div>
        </details>

        <details class="radius-explain">
          <summary>How does AI detection work?</summary>
          <div class="radius-explain-body">
            <p>The AI likelihood score combines two heuristics: detection of common AI-generated phrasing patterns (e.g., "in today's fast-paced world", "it's important to note") and sentence length uniformity analysis.</p>
            <p>AI-generated text tends to use predictable filler phrases and produce sentences of more uniform length than human writing. This is a rough heuristic — low scores don't guarantee human authorship, and high scores don't confirm AI generation.</p>
          </div>
        </details>

        <div class="radius-sub-title" style="margin-top:20px">Article Metadata</div>
        <div class="radius-meta-list">
          <div class="radius-meta-row"><span>Domain</span><span>${r.meta.domain}</span></div>
          <div class="radius-meta-row"><span>Author</span><span>${r.meta.author || "Not detected"}</span></div>
          <div class="radius-meta-row"><span>Published</span><span>${r.meta.publishDate || "Not detected"}</span></div>
          <div class="radius-meta-row"><span>Word count</span><span>${r.meta.wordCount.toLocaleString()}</span></div>
        </div>
      </div>`;
  }

  // ── Event listeners ───────────────────────────────────────────────

  function attachListeners() {
    // Toggle expand/collapse
    panel.addEventListener("click", (e) => {
      const toggle = e.target.closest("#radiusToggle");
      if (toggle) {
        panel.classList.remove("radius-collapsed");
        panel.classList.add("radius-expanded");
        panel.innerHTML = buildExpandedHTML(analysisResult);
        attachExpandedListeners();
        return;
      }
    });
  }

  function attachExpandedListeners() {
    // Close button
    const closeBtn = panel.querySelector("#radiusClose");
    closeBtn?.addEventListener("click", () => {
      panel.classList.remove("radius-expanded");
      panel.classList.add("radius-collapsed");
      panel.innerHTML = buildCollapsedHTML(analysisResult);
      attachListeners();
    });

    // Theme toggle
    const themeBtn = panel.querySelector("#radiusThemeBtn");
    themeBtn?.addEventListener("click", () => {
      panel.classList.toggle("radius-dark");
    });

    // Tab switching
    const tabs = panel.querySelectorAll(".radius-tab");
    tabs.forEach(tab => {
      tab.addEventListener("click", () => {
        currentTab = tab.dataset.tab;
        tabs.forEach(t => t.classList.remove("radius-tab-active"));
        tab.classList.add("radius-tab-active");
        const content = panel.querySelector("#radiusContent");
        if (content) content.innerHTML = buildTabContent(currentTab, analysisResult);

        if (currentTab === "narrative") {
          loadComparisonArticles();
        }
      });
    });
  }

  // ── Load comparison articles via background worker + Gemini ───────

  function loadComparisonArticles() {
    const container = panel?.querySelector("#radiusCompareArticles");
    if (!container || !analysisResult) return;

    const headline = analysisResult.meta.headline || "";
    const domain = analysisResult.meta.domain || "";

    if (!headline) {
      container.innerHTML = '<div class="radius-muted" style="grid-column:1/-1">No headline detected.</div>';
      return;
    }

    try {
      chrome.runtime.sendMessage(
        { type: "gemini_compare", headline: headline, domain: domain },
        function (resp) {
          if (!container || !panel) return;

          if (resp && resp.ok && resp.articles && resp.articles.length > 0) {
            let html = "";
            for (const a of resp.articles) {
              const leanColor = a.lean === "left" ? "#04BADE"
                              : a.lean === "right" ? "#FF6961"
                              : "#6b6b6b";
              html += `
                <a href="${a.url}" target="_blank" rel="noopener" class="radius-compare-link">
                  <span class="radius-compare-name" title="${a.title}">${a.outlet}</span>
                  <span class="radius-compare-lean" style="color:${leanColor}">${a.lean}</span>
                </a>`;
            }
            container.innerHTML = html;
          } else {
            // Fallback to search links
            const topic = extractTopicFromHeadline(headline);
            container.innerHTML = buildComparisonLinks(topic);
          }
        }
      );
    } catch (e) {
      const topic = extractTopicFromHeadline(headline);
      container.innerHTML = buildComparisonLinks(topic);
    }
  }

  // ── Public API ────────────────────────────────────────────────────

  function destroy() {
    if (panel) { panel.remove(); panel = null; }
  }

  return { create, destroy };
})();
