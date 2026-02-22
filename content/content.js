/**
 * Radius — Content Script Controller
 *
 * Entry point for the overlay system. Orchestrates:
 * 1. Page detection (is this a news article?)
 * 2. Article parsing
 * 3. Analysis pipeline
 * 4. Overlay rendering
 * 5. Per-URL caching
 *
 * Runs at document_idle to avoid blocking page render.
 */

(function () {
  const LOG = (...args) => console.log("[Radius]", ...args);
  const ERR = (...args) => console.error("[Radius]", ...args);

  // ── requestIdleCallback polyfill ────────────────────────────────

  if (!window.requestIdleCallback) {
    window.requestIdleCallback = function (cb) {
      return setTimeout(function () { cb({ timeRemaining: function () { return 50; } }); }, 1);
    };
  }

  // ── Cache layer ─────────────────────────────────────────────────

  var CACHE_KEY = "radius_analysis_cache";
  var CACHE_TTL = 30 * 60 * 1000;

  function getCachedAnalysis(url, callback) {
    try {
      chrome.storage.local.get(CACHE_KEY, function (result) {
        if (chrome.runtime.lastError) { callback(null); return; }
        var cache = (result && result[CACHE_KEY]) || {};
        var entry = cache[url];
        if (entry && (Date.now() - entry.timestamp) < CACHE_TTL) {
          callback(entry.data);
        } else {
          callback(null);
        }
      });
    } catch (e) {
      callback(null);
    }
  }

  function setCachedAnalysis(url, data) {
    try {
      chrome.storage.local.get(CACHE_KEY, function (result) {
        if (chrome.runtime.lastError) return;
        var cache = (result && result[CACHE_KEY]) || {};
        var entries = Object.keys(cache);
        if (entries.length > 50) {
          var sorted = entries.sort(function (a, b) {
            return (cache[a].timestamp || 0) - (cache[b].timestamp || 0);
          });
          for (var i = 0; i < sorted.length - 40; i++) {
            delete cache[sorted[i]];
          }
        }
        cache[url] = { data: data, timestamp: Date.now() };
        chrome.storage.local.set({ radius_analysis_cache: cache });
      });
    } catch (e) { /* ignore */ }
  }

  // ── Load outlet map from storage ────────────────────────────────

  function loadOutletMap(callback) {
    try {
      chrome.storage.local.get("radius_outlet_map", function (result) {
        if (chrome.runtime.lastError || !result || !result.radius_outlet_map) {
          callback();
          return;
        }
        window.RadiusOutletMap = new Map(Object.entries(result.radius_outlet_map));
        callback();
      });
    } catch (e) {
      callback();
    }
  }

  // ── Main pipeline ───────────────────────────────────────────────

  function run() {
    try {
      var Parser = window.RadiusParser;
      var Analyzer = window.RadiusAnalyzer;
      var Overlay = window.RadiusOverlay;

      if (!Parser) { ERR("RadiusParser not loaded"); return; }
      if (!Analyzer) { ERR("RadiusAnalyzer not loaded"); return; }
      if (!Overlay) { ERR("RadiusOverlay not loaded"); return; }

      LOG("Parsing page:", location.href);

      var articleData;
      try {
        articleData = Parser.parse();
      } catch (e) {
        ERR("Parser.parse() failed:", e);
        return;
      }

      LOG("Parse result:", articleData.isArticle, "confidence:", articleData.confidence, "signals:", articleData.signals);

      if (!articleData.isArticle) {
        LOG("Not an article. Reason:", articleData.reason || "low confidence");
        return;
      }

      // Check cache first
      getCachedAnalysis(articleData.url, function (cached) {
        if (cached) {
          LOG("Using cached analysis");
          try { Overlay.create(cached); } catch (e) { ERR("Overlay.create failed (cached):", e); }
          return;
        }

        // Get recent visits for reinforcement analysis
        var recentVisits = [];
        try {
          chrome.storage.local.get("radius_visits", function (result) {
            if (!chrome.runtime.lastError && result) {
              recentVisits = result.radius_visits || [];
            }
            runAnalysis(articleData, recentVisits, Analyzer, Overlay);
          });
        } catch (e) {
          runAnalysis(articleData, recentVisits, Analyzer, Overlay);
        }
      });
    } catch (e) {
      ERR("run() failed:", e);
    }
  }

  function runAnalysis(articleData, recentVisits, Analyzer, Overlay) {
    LOG("Running analysis on", articleData.wordCount, "words");

    requestIdleCallback(function () {
      try {
        var analysis = Analyzer.analyze(articleData, recentVisits);
        LOG("Analysis complete:", analysis.ideology.leanSummary, "confidence:", analysis.ideology.confidence);

        setCachedAnalysis(articleData.url, analysis);

        try {
          Overlay.create(analysis);
          LOG("Overlay created");
        } catch (e) {
          ERR("Overlay.create failed:", e);
        }
      } catch (e) {
        ERR("Analyzer.analyze failed:", e);
      }
    }, { timeout: 2000 });
  }

  // ── Bootstrap ───────────────────────────────────────────────────

  function boot() {
    LOG("Booting on", location.hostname);
    loadOutletMap(function () {
      setTimeout(run, 300);
    });
  }

  if (document.readyState === "complete" || document.readyState === "interactive") {
    setTimeout(boot, 200);
  } else {
    document.addEventListener("DOMContentLoaded", function () {
      setTimeout(boot, 200);
    });
  }
})();
