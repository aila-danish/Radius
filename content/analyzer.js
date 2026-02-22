/**
 * Radius — NLP Analysis Engine
 *
 * Heuristic analysis of article text across all epistemic dimensions.
 * Every function takes parsed article data and returns structured scores.
 *
 * All analysis is client-side pattern matching — honest about its
 * heuristic nature. Confidence scores reflect analytical certainty.
 *
 * Exposes via window.RadiusAnalyzer.
 */

window.RadiusAnalyzer = (() => {
  const L = window.RadiusLex;

  if (!L) {
    console.error("[Radius] RadiusLex not loaded — analyzer disabled");
    return { analyze: function () { return null; } };
  }

  // ── Ideology: Multi-axis positioning ──────────────────────────────

  function analyzeIdeology(text, wordCount) {
    const axes = {};
    let totalSignals = 0;

    for (const [key, axis] of Object.entries(L.IDEOLOGY)) {
      const aCount = L.countMatches(text, axis.a);
      const bCount = L.countMatches(text, axis.b);
      const total = aCount + bCount;
      totalSignals += total;

      // Position: -1 (pole A) to +1 (pole B), 0 = center
      let position = 0;
      if (total > 0) {
        position = (bCount - aCount) / total;
      }

      // Intensity: how much this axis features in the text
      const intensity = Math.min(total / Math.max(wordCount / 100, 1), 1);

      axes[key] = {
        label: axis.label,
        poleA: axis.poleA,
        poleB: axis.poleB,
        position: Math.round(position * 100) / 100,
        intensity: Math.round(intensity * 100) / 100,
        aCount,
        bCount,
        total,
      };
    }

    // Overall lean summary
    const positions = Object.values(axes);
    const avgPosition = positions.reduce((s, a) => s + a.position, 0) / positions.length;
    const distanceFromCenter = Math.abs(avgPosition);

    // Confidence based on signal density
    const signalDensity = totalSignals / Math.max(wordCount / 50, 1);
    const confidence = Math.min(Math.round(signalDensity * 50) / 100, 0.95);

    let leanSummary;
    if (distanceFromCenter < 0.1) leanSummary = "Centre";
    else if (avgPosition < -0.3) leanSummary = "Left-leaning";
    else if (avgPosition < -0.1) leanSummary = "Centre-left";
    else if (avgPosition > 0.3) leanSummary = "Right-leaning";
    else if (avgPosition > 0.1) leanSummary = "Centre-right";
    else leanSummary = "Mixed signals";

    return {
      axes,
      avgPosition: Math.round(avgPosition * 100) / 100,
      distanceFromCenter: Math.round(distanceFromCenter * 100) / 100,
      leanSummary,
      confidence,
      totalSignals,
    };
  }

  // ── Framing & Emotional Bias ──────────────────────────────────────

  function analyzeFraming(text, wordCount) {
    const tones = {};
    let maxCount = 0;
    let dominantTone = "neutral";

    for (const [key, tone] of Object.entries(L.EMOTION)) {
      const count = L.countMatches(text, tone.words);
      const density = count / Math.max(wordCount / 100, 1);
      tones[key] = {
        label: tone.label,
        color: tone.color,
        count,
        density: Math.round(density * 100) / 100,
        intensity: Math.min(Math.round(density * 30), 100),
      };
      if (count > maxCount && key !== "neutral") {
        maxCount = count;
        dominantTone = key;
      }
    }

    // Overall emotional intensity (excluding neutral)
    const emotionalWords = Object.entries(tones)
      .filter(([k]) => k !== "neutral")
      .reduce((s, [, v]) => s + v.count, 0);
    const neutralWords = tones.neutral.count;
    const emotionalIntensity = Math.min(
      Math.round((emotionalWords / Math.max(emotionalWords + neutralWords, 1)) * 100),
      100
    );

    // Certainty analysis
    const highCertainty = L.countMatches(text, L.CERTAINTY.high);
    const hedging = L.countMatches(text, L.CERTAINTY.hedging);
    const certaintyTotal = highCertainty + hedging;
    const certaintyScore = certaintyTotal > 0
      ? Math.round((highCertainty / certaintyTotal) * 100)
      : 50;

    // Moral foundations
    const moralFoundations = {};
    let maxMoral = 0;
    let dominantMoral = null;

    for (const [key, foundation] of Object.entries(L.MORAL_FOUNDATIONS)) {
      const count = L.countMatches(text, foundation.words);
      moralFoundations[key] = {
        label: foundation.label,
        color: foundation.color,
        count,
        intensity: Math.min(Math.round((count / Math.max(wordCount / 100, 1)) * 25), 100),
      };
      if (count > maxMoral) {
        maxMoral = count;
        dominantMoral = key;
      }
    }

    // Opinion vs factual tone
    const opinionCount = L.countMatches(text, L.OPINION_MARKERS);
    const factualCount = L.countMatches(text, L.FACTUAL_MARKERS);
    const toneTotal = opinionCount + factualCount;
    const opinionPercent = toneTotal > 0
      ? Math.round((opinionCount / toneTotal) * 100)
      : 50;

    return {
      tones,
      dominantTone: tones[dominantTone]?.label || "Neutral",
      emotionalIntensity,
      certaintyScore,
      highCertaintyCount: highCertainty,
      hedgingCount: hedging,
      moralFoundations,
      dominantMoral: dominantMoral ? moralFoundations[dominantMoral].label : "None detected",
      opinionPercent,
      factualPercent: 100 - opinionPercent,
    };
  }

  // ── Evidence Quality ──────────────────────────────────────────────

  function analyzeEvidence(text, html, wordCount) {
    const namedSources = L.extractRegexMatches(text, L.EVIDENCE.named_source);
    const anonSources = L.countRegexMatches(text, L.EVIDENCE.anonymous_source);
    const dataRefs = L.countRegexMatches(text, L.EVIDENCE.data_reference);
    const opposingViews = L.countRegexMatches(text, L.EVIDENCE.opposing_view);
    const hyperlinks = L.countRegexMatches(html || "", L.EVIDENCE.hyperlink);
    const quotes = L.countRegexMatches(text, L.EVIDENCE.quote);
    const speculation = L.countRegexMatches(text, L.EVIDENCE.speculation);
    const primarySrc = L.countRegexMatches(text, L.EVIDENCE.primary_source);
    const secondarySrc = L.countRegexMatches(text, L.EVIDENCE.secondary_source);

    // Unique named sources
    const uniqueNames = new Set(namedSources.map(s => s.replace(/^(?:said|told|stated|explained|argued|noted|wrote|according to)\s+/i, "").trim()));

    // Argument strength: composite score
    const sourceScore = Math.min(uniqueNames.size * 12, 30);
    const dataScore = Math.min(dataRefs * 8, 20);
    const linkScore = Math.min(hyperlinks * 4, 15);
    const quoteScore = Math.min(quotes * 5, 15);
    const viewpointScore = opposingViews > 0 ? 20 : 0;
    const argumentStrength = Math.min(sourceScore + dataScore + linkScore + quoteScore + viewpointScore, 100);

    // Speculation density
    const speculationDensity = Math.min(Math.round((speculation / Math.max(wordCount / 200, 1)) * 100), 100);

    // Quote diversity: ratio of unique sources who are quoted
    const quoteDiversity = uniqueNames.size > 0
      ? Math.min(Math.round((quotes / uniqueNames.size) * 50), 100)
      : 0;

    return {
      namedSourceCount: uniqueNames.size,
      namedSources: [...uniqueNames].slice(0, 10),
      anonymousSourceCount: anonSources,
      dataBackedClaims: dataRefs,
      hyperlinkCount: hyperlinks,
      opposingViewpoints: opposingViews,
      hasOpposingViews: opposingViews > 0,
      primarySources: primarySrc,
      secondarySources: secondarySrc,
      quoteCount: quotes,
      speculationCount: speculation,
      argumentStrength,
      speculationDensity,
      quoteDiversity,
    };
  }

  // ── Rhetorical Devices ────────────────────────────────────────────

  function analyzeRhetoric(text) {
    const detected = [];

    for (const [key, device] of Object.entries(L.RHETORIC)) {
      let totalMatches = 0;
      const examples = [];

      for (const pattern of device.patterns) {
        const matches = [...text.matchAll(new RegExp(pattern.source, pattern.flags))];
        totalMatches += matches.length;
        for (const m of matches.slice(0, 2)) {
          examples.push(m[0].trim());
        }
      }

      if (totalMatches > 0) {
        detected.push({
          key,
          label: device.label,
          description: device.desc,
          count: totalMatches,
          examples: examples.slice(0, 3),
        });
      }
    }

    detected.sort((a, b) => b.count - a.count);
    return { devices: detected, total: detected.length };
  }

  // ── Missing Context / Omission Detection ──────────────────────────

  function analyzeContextGaps(text) {
    const gaps = [];

    for (const [key, gap] of Object.entries(L.CONTEXT_GAPS)) {
      const triggerCount = L.countRegexMatches(text, gap.triggers);
      const absenceCount = L.countRegexMatches(text, gap.absence);

      // If the topic is discussed (trigger present) but context is missing (absence low)
      if (triggerCount >= 2 && absenceCount < 2) {
        gaps.push({
          key,
          label: gap.label,
          description: gap.description,
          triggerStrength: triggerCount,
          contextPresent: absenceCount,
          severity: triggerCount >= 4 && absenceCount === 0 ? "high" : "moderate",
        });
      }
    }

    gaps.sort((a, b) => b.triggerStrength - a.triggerStrength);
    return { gaps, total: gaps.length };
  }

  // ── AI Content Detection ──────────────────────────────────────────

  function analyzeAILikelihood(text) {
    let patternHits = 0;
    const examples = [];

    for (const pattern of L.AI_INDICATORS.patterns) {
      const matches = [...text.matchAll(new RegExp(pattern.source, pattern.flags))];
      patternHits += matches.length;
      for (const m of matches.slice(0, 1)) {
        examples.push(m[0].trim());
      }
    }

    // Sentence uniformity check: AI tends to produce uniform sentence lengths
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 10);
    let uniformity = 0;
    if (sentences.length > 5) {
      const lengths = sentences.map(s => s.trim().split(/\s+/).length);
      const avg = lengths.reduce((a, b) => a + b, 0) / lengths.length;
      const variance = lengths.reduce((s, l) => s + Math.pow(l - avg, 2), 0) / lengths.length;
      const stdDev = Math.sqrt(variance);
      const coeffOfVariation = stdDev / avg;
      // Low variation = more AI-like
      uniformity = coeffOfVariation < 0.25 ? 30 : coeffOfVariation < 0.4 ? 15 : 0;
    }

    const score = Math.min(patternHits * 15 + uniformity, 100);

    let label;
    if (score >= 60) label = "Likely AI-assisted";
    else if (score >= 30) label = "Possible AI elements";
    else label = "Likely human-written";

    return { score, label, patternHits, examples, uniformity };
  }

  // ── Reinforcement check (uses stored visit data) ──────────────────

  function analyzeReinforcement(articleData, recentVisits) {
    if (!recentVisits || recentVisits.length < 3) {
      return { hasData: false, message: "Not enough reading history for pattern analysis." };
    }

    const recent = recentVisits.slice(-20);

    // Check leaning alignment
    const leanCounts = {};
    for (const v of recent) {
      leanCounts[v.leaning] = (leanCounts[v.leaning] || 0) + 1;
    }
    const dominantLean = Object.entries(leanCounts)
      .sort((a, b) => b[1] - a[1])[0];
    const dominantLeanPct = dominantLean
      ? Math.round((dominantLean[1] / recent.length) * 100)
      : 0;

    // Check topic alignment
    const topicCounts = {};
    for (const v of recent) {
      topicCounts[v.topic] = (topicCounts[v.topic] || 0) + 1;
    }
    const dominantTopic = Object.entries(topicCounts)
      .sort((a, b) => b[1] - a[1])[0];

    // Compare article against pattern
    const outletInfo = window.RadiusOutletMap?.get(articleData.domain);
    const articleLean = outletInfo?.leaning || null;
    const articleTopic = outletInfo?.topic || null;

    let alignment = "unknown";
    let message = "";

    if (articleLean && dominantLean) {
      const leanMatch = articleLean === dominantLean[0];
      const topicMatch = articleTopic && dominantTopic && articleTopic === dominantTopic[0];

      if (leanMatch && topicMatch) {
        alignment = "strongly_aligned";
        message = `This article aligns strongly with your recent reading pattern (${dominantLeanPct}% of recent reads share this leaning).`;
      } else if (leanMatch) {
        alignment = "aligned";
        message = `This article's political positioning matches your most-read leaning (${dominantLean[0]}).`;
      } else if (!leanMatch) {
        alignment = "divergent";
        message = `This article challenges your recent reading pattern — your recent reads lean ${dominantLean[0]}, this outlet leans ${articleLean}.`;
      }
    } else {
      message = "This outlet is not in the Radius database. Reading untracked sources broadens your perspective.";
    }

    return {
      hasData: true,
      alignment,
      message,
      dominantLean: dominantLean?.[0] || null,
      dominantLeanPct,
      dominantTopic: dominantTopic?.[0] || null,
      articleLean,
      articleTopic,
    };
  }

  // ── Full analysis pipeline ────────────────────────────────────────

  function analyze(articleData, recentVisits) {
    const { text, html, wordCount } = articleData;

    return {
      ideology: analyzeIdeology(text, wordCount),
      framing: analyzeFraming(text, wordCount),
      evidence: analyzeEvidence(text, html, wordCount),
      rhetoric: analyzeRhetoric(text),
      contextGaps: analyzeContextGaps(text),
      aiLikelihood: analyzeAILikelihood(text),
      reinforcement: analyzeReinforcement(articleData, recentVisits),
      meta: {
        wordCount,
        url: articleData.url,
        domain: articleData.domain,
        headline: articleData.headline,
        author: articleData.author,
        publishDate: articleData.publishDate,
        analysisTimestamp: Date.now(),
      },
    };
  }

  return { analyze };
})();
