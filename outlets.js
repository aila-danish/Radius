/**
 * Radius Outlet Database
 *
 * Each outlet is classified along three axes:
 *   - leaning:  far-left | left | centre-left | centre | centre-right | right | far-right
 *   - type:     broadsheet | tabloid | digital-native | state-funded | independent
 *   - topic:    politics | science | culture | sport | business | environment | other
 */

export const outlets = [
  // ── UK broadsheets ────────────────────────────────────────────────
  { domain: "theguardian.com",   name: "The Guardian",        leaning: "left",         type: "broadsheet",    topic: "politics" },
  { domain: "thetimes.co.uk",    name: "The Times",           leaning: "centre-right", type: "broadsheet",    topic: "politics" },
  { domain: "telegraph.co.uk",   name: "The Telegraph",       leaning: "right",        type: "broadsheet",    topic: "politics" },
  { domain: "ft.com",            name: "Financial Times",     leaning: "centre",       type: "broadsheet",    topic: "business" },

  // ── UK tabloids ───────────────────────────────────────────────────
  { domain: "dailymail.co.uk",   name: "Daily Mail",          leaning: "right",        type: "tabloid",       topic: "politics" },
  { domain: "mirror.co.uk",      name: "Daily Mirror",        leaning: "left",         type: "tabloid",       topic: "politics" },
  { domain: "thesun.co.uk",      name: "The Sun",             leaning: "right",        type: "tabloid",       topic: "politics" },

  // ── UK state-funded ───────────────────────────────────────────────
  { domain: "bbc.co.uk",         name: "BBC News",            leaning: "centre",       type: "state-funded",  topic: "politics" },

  // ── UK digital-native ─────────────────────────────────────────────
  { domain: "independent.co.uk", name: "The Independent",     leaning: "centre-left",  type: "digital-native", topic: "politics" },
  { domain: "skynews.com",       name: "Sky News",            leaning: "centre-right", type: "digital-native", topic: "politics" },
  { domain: "spectator.co.uk",   name: "The Spectator",       leaning: "right",        type: "digital-native", topic: "politics" },
  { domain: "newstatesman.com",  name: "New Statesman",       leaning: "centre-left",  type: "digital-native", topic: "politics" },

  // ── US broadsheets ────────────────────────────────────────────────
  { domain: "nytimes.com",       name: "New York Times",      leaning: "centre-left",  type: "broadsheet",    topic: "politics" },
  { domain: "washingtonpost.com",name: "Washington Post",     leaning: "centre-left",  type: "broadsheet",    topic: "politics" },
  { domain: "wsj.com",           name: "Wall Street Journal", leaning: "centre-right", type: "broadsheet",    topic: "business" },

  // ── US state-funded ───────────────────────────────────────────────
  { domain: "npr.org",           name: "NPR",                 leaning: "centre-left",  type: "state-funded",  topic: "politics" },

  // ── US digital-native ─────────────────────────────────────────────
  { domain: "foxnews.com",       name: "Fox News",            leaning: "right",        type: "digital-native", topic: "politics" },
  { domain: "theatlantic.com",   name: "The Atlantic",        leaning: "centre-left",  type: "digital-native", topic: "culture" },
  { domain: "vice.com",          name: "VICE",                leaning: "left",         type: "digital-native", topic: "culture" },
  { domain: "buzzfeednews.com",  name: "BuzzFeed News",       leaning: "centre-left",  type: "digital-native", topic: "culture" },
  { domain: "breitbart.com",     name: "Breitbart",           leaning: "far-right",    type: "digital-native", topic: "politics" },
  { domain: "jacobinmag.com",    name: "Jacobin",             leaning: "far-left",     type: "digital-native", topic: "politics" },
  { domain: "theintercept.com",  name: "The Intercept",       leaning: "left",         type: "digital-native", topic: "politics" },
  { domain: "motherjones.com",   name: "Mother Jones",        leaning: "left",         type: "digital-native", topic: "politics" },
  { domain: "nationalreview.com",name: "National Review",     leaning: "right",        type: "digital-native", topic: "politics" },
  { domain: "politico.com",      name: "Politico",            leaning: "centre",       type: "digital-native", topic: "politics" },

  // ── International ─────────────────────────────────────────────────
  { domain: "aljazeera.com",     name: "Al Jazeera",          leaning: "centre",       type: "state-funded",  topic: "politics" },
  { domain: "dw.com",            name: "Deutsche Welle",      leaning: "centre",       type: "state-funded",  topic: "politics" },
  { domain: "euronews.com",      name: "Euronews",            leaning: "centre",       type: "digital-native", topic: "politics" },
  { domain: "reuters.com",       name: "Reuters",             leaning: "centre",       type: "digital-native", topic: "politics" },
  { domain: "apnews.com",        name: "AP News",             leaning: "centre",       type: "digital-native", topic: "politics" },
  { domain: "economist.com",     name: "The Economist",       leaning: "centre",       type: "digital-native", topic: "business" },

  // ── Science / tech ────────────────────────────────────────────────
  { domain: "wired.com",         name: "WIRED",               leaning: "centre",       type: "digital-native", topic: "science" },
  { domain: "newscientist.com",  name: "New Scientist",       leaning: "centre",       type: "digital-native", topic: "science" },
  { domain: "nature.com",        name: "Nature",              leaning: "centre",       type: "digital-native", topic: "science" },
];

/**
 * Build a fast lookup map: domain → outlet object.
 * Used by the background service worker to check incoming URLs in O(1).
 */
export const outletMap = new Map(outlets.map(o => [o.domain, o]));
