/**
 * Radius – Background Service Worker
 *
 * Listens to every tab navigation. When a page finishes loading,
 * checks the domain against the outlet database. If recognised,
 * logs the visit to chrome.storage.local under 'radius_visits'
 * and builds exposure metadata under 'radius_exposure'.
 */

import { outletMap } from "./outlets.js";
import { buildContentMetadata } from "./exposure.js";
import { getComparisonArticles } from "./gemini.js";

function extractDomain(urlString) {
  try {
    const host = new URL(urlString).hostname;
    return host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

async function logVisit(outlet, url) {
  const now = Date.now();
  const entry = {
    domain:     outlet.domain,
    outletName: outlet.name,
    leaning:    outlet.leaning,
    type:       outlet.type,
    topic:      outlet.topic,
    timestamp:  now,
  };

  const result = await chrome.storage.local.get(["radius_visits", "radius_exposure"]);
  const visits = result.radius_visits || [];
  const exposure = result.radius_exposure || [];

  visits.push(entry);

  const metadata = buildContentMetadata(outlet, url, "", visits);
  exposure.push(metadata);

  await chrome.storage.local.set({
    radius_visits: visits,
    radius_exposure: exposure,
  });
}

// ── Sync outlet map to storage for content script access ────────────

function syncOutletMap() {
  const obj = {};
  for (const [domain, outlet] of outletMap) {
    obj[domain] = outlet;
  }
  chrome.storage.local.set({ radius_outlet_map: obj });
}

chrome.runtime.onInstalled.addListener(() => syncOutletMap());
chrome.runtime.onStartup.addListener(() => syncOutletMap());

// ── Message handler for content script Gemini requests ──────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "gemini_compare") {
    getComparisonArticles(msg.headline, msg.domain)
      .then(articles => sendResponse({ ok: true, articles }))
      .catch(err => sendResponse({ ok: false, error: err.message }));
    return true; // async response
  }
});

// ── Tab update listener ─────────────────────────────────────────────

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url) return;

  const domain = extractDomain(tab.url);
  if (!domain) return;

  const outlet = outletMap.get(domain);
  if (!outlet) return;

  logVisit(outlet, tab.url);
});
