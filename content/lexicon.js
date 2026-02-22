/**
 * Radius — Lexicon & Pattern Database
 *
 * Keyword dictionaries, regex patterns, and scoring weights for
 * heuristic NLP analysis. All analysis runs client-side using
 * these pattern databases — no external API calls.
 *
 * Loaded as a content script; exposes via window.RadiusLex.
 */

window.RadiusLex = (() => {
  // ── Ideology axes keyword banks ───────────────────────────────────
  // Each axis has two poles. Words are scored +1 (pole A) or -1 (pole B).
  // Bigrams/trigrams are included as joined strings for phrase matching.

  const IDEOLOGY = {
    economic: {
      label: "Economic",
      poleA: "State",
      poleB: "Market",
      a: [
        "regulation", "redistribute", "redistribution", "welfare", "public spending",
        "social safety net", "universal healthcare", "nationalize", "nationalisation",
        "state-owned", "public ownership", "subsidy", "subsidies", "progressive tax",
        "wealth tax", "minimum wage", "workers rights", "collective bargaining",
        "trade union", "public sector", "government intervention", "price controls",
        "rent control", "social housing", "public investment", "austerity",
        "inequality", "poverty", "exploitation", "living wage",
      ],
      b: [
        "deregulation", "free market", "privatize", "privatisation", "private sector",
        "tax cut", "tax relief", "enterprise", "entrepreneurship", "competition",
        "market forces", "fiscal responsibility", "balanced budget", "small government",
        "shareholder", "profit", "innovation", "business friendly", "red tape",
        "economic freedom", "supply side", "trickle down", "laissez faire",
        "free trade", "market economy", "property rights", "capital gains",
        "deregulate", "competitive markets", "venture capital",
      ],
    },
    social: {
      label: "Social",
      poleA: "Collective",
      poleB: "Individual",
      a: [
        "community", "solidarity", "social justice", "equity", "inclusion",
        "diversity", "systemic", "structural", "collective", "common good",
        "social responsibility", "human rights", "civil rights", "equality",
        "marginalized", "underrepresented", "intersectional", "privilege",
        "discrimination", "oppression", "vulnerable", "accessibility",
        "representation", "affirmative action", "social cohesion",
        "public health", "collective action", "mutual aid",
      ],
      b: [
        "individual", "personal responsibility", "liberty", "freedom",
        "self-reliance", "meritocracy", "merit", "personal choice",
        "autonomy", "independence", "self-determination", "voluntary",
        "private", "traditional values", "family values", "heritage",
        "sovereignty", "individual rights", "personal freedom",
        "self-made", "hard work", "bootstrap", "earned",
        "competition", "aspiration", "achievement",
      ],
    },
    institutional: {
      label: "Institutional Trust",
      poleA: "Pro-Establishment",
      poleB: "Anti-Establishment",
      a: [
        "institution", "institutional", "expert", "expertise", "consensus",
        "peer reviewed", "evidence based", "scientific consensus", "authority",
        "official", "government", "regulation", "oversight", "accountability",
        "transparency", "rule of law", "democratic process", "established",
        "mainstream", "credible", "verified", "fact check", "reputable",
        "trusted source", "professional", "qualified", "certified",
        "standards", "protocol", "framework",
      ],
      b: [
        "establishment", "elite", "elites", "deep state", "corrupt",
        "cover up", "coverup", "mainstream media", "msm", "agenda",
        "puppet", "controlled", "rigged", "wake up", "sheeple",
        "censorship", "silenced", "suppressed", "hidden truth",
        "they dont want you to know", "big pharma", "big tech",
        "oligarchy", "plutocracy", "crony", "insider",
        "whistleblower", "exposed", "scandal", "swamp",
      ],
    },
    global: {
      label: "Globalism",
      poleA: "Global",
      poleB: "National",
      a: [
        "international", "global", "globalisation", "globalization",
        "multilateral", "united nations", "international community",
        "cooperation", "treaty", "accord", "alliance", "partnership",
        "open borders", "immigration", "multicultural", "cosmopolitan",
        "foreign aid", "development", "humanitarian", "refugee",
        "climate agreement", "world trade", "european union",
        "interconnected", "interdependent", "global south",
      ],
      b: [
        "sovereignty", "national interest", "patriot", "patriotic",
        "domestic", "homeland", "border security", "immigration control",
        "national identity", "national security", "protectionism",
        "tariff", "self-sufficiency", "independence", "sovereign",
        "nationalist", "our country", "our people", "citizens first",
        "border wall", "deportation", "illegal immigration",
        "trade deficit", "reshoring", "onshoring",
      ],
    },
  };

  // ── Emotional tone keywords ───────────────────────────────────────

  const EMOTION = {
    fear: {
      label: "Fear",
      color: "#b04040",
      words: [
        "threat", "danger", "dangerous", "alarming", "devastating",
        "catastrophic", "crisis", "emergency", "terrifying", "horrifying",
        "nightmare", "panic", "chaotic", "collapse", "destruction",
        "fatal", "deadly", "lethal", "risk", "peril", "dire",
        "unprecedented threat", "looming", "imminent", "spiraling",
        "out of control", "skyrocketing", "plummeting", "warning",
      ],
    },
    outrage: {
      label: "Outrage",
      color: "#c05030",
      words: [
        "outrageous", "disgusting", "shameful", "unacceptable",
        "scandalous", "appalling", "despicable", "unconscionable",
        "inexcusable", "deplorable", "abhorrent", "reprehensible",
        "sickening", "grotesque", "atrocity", "travesty", "farce",
        "hypocrisy", "betrayal", "insult", "slap in the face",
        "double standard", "blatant", "egregious",
      ],
    },
    moral_urgency: {
      label: "Moral Urgency",
      color: "#d4a030",
      words: [
        "must act", "we must", "imperative", "critical", "urgent",
        "cannot afford", "duty", "obligation", "responsibility",
        "at stake", "now more than ever", "time is running out",
        "moral imperative", "existential", "turning point",
        "crossroads", "wake-up call", "cannot ignore", "demand",
        "unequivocal", "non-negotiable",
      ],
    },
    optimism: {
      label: "Optimism",
      color: "#588157",
      words: [
        "progress", "breakthrough", "promising", "hopeful", "positive",
        "encouraging", "milestone", "achievement", "success", "triumph",
        "innovative", "transformative", "revolutionary", "opportunity",
        "solution", "improvement", "growth", "flourish", "thrive",
        "inspiring", "remarkable", "historic achievement",
      ],
    },
    neutral: {
      label: "Neutral",
      color: "#6b6b6b",
      words: [
        "reported", "stated", "according to", "data shows",
        "announced", "confirmed", "noted", "indicated", "published",
        "released", "measured", "recorded", "estimated",
        "analysis found", "survey found", "study found",
        "researchers said", "officials said",
      ],
    },
  };

  // ── Certainty language ────────────────────────────────────────────

  const CERTAINTY = {
    high: [
      "clearly", "obviously", "undeniably", "undoubtedly", "certainly",
      "without question", "without doubt", "unquestionably", "indisputably",
      "definitively", "absolutely", "categorically", "unmistakably",
      "beyond doubt", "irrefutably", "incontrovertibly", "plainly",
      "it is clear that", "there is no doubt", "the fact is",
      "make no mistake", "the truth is", "everyone knows",
    ],
    hedging: [
      "might", "could", "possibly", "perhaps", "may", "suggests",
      "appears", "seems", "likely", "unlikely", "probable",
      "it is possible", "remains to be seen", "some argue",
      "on the other hand", "however", "although", "nevertheless",
      "to some extent", "arguably", "debatable", "uncertain",
      "estimated", "approximately", "roughly",
    ],
  };

  // ── Moral Foundations ─────────────────────────────────────────────
  // Based on Moral Foundations Theory (Haidt et al.)

  const MORAL_FOUNDATIONS = {
    harm: {
      label: "Care / Harm",
      color: "#b04040",
      words: [
        "suffer", "suffering", "cruel", "cruelty", "harm", "hurt",
        "pain", "victim", "abuse", "violence", "protect", "care",
        "compassion", "empathy", "vulnerable", "helpless", "safe",
        "safety", "welfare", "wellbeing", "trauma", "damage",
      ],
    },
    fairness: {
      label: "Fairness",
      color: "#d4a030",
      words: [
        "fair", "unfair", "justice", "injustice", "equal", "equality",
        "rights", "discrimination", "bias", "prejudice", "equitable",
        "deserve", "earned", "entitled", "proportional", "impartial",
        "reciprocity", "cheating", "fraud", "corrupt",
      ],
    },
    authority: {
      label: "Authority",
      color: "#344E41",
      words: [
        "authority", "respect", "tradition", "order", "law",
        "discipline", "duty", "hierarchy", "obedience", "leader",
        "leadership", "institution", "rule", "regulation", "govern",
        "legitimate", "subversion", "chaos", "anarchy", "rebellion",
      ],
    },
    loyalty: {
      label: "Loyalty",
      color: "#588157",
      words: [
        "loyal", "loyalty", "patriot", "patriotic", "country",
        "nation", "team", "solidarity", "unity", "together",
        "betray", "traitor", "treason", "us", "them", "our",
        "family", "community", "belong", "member",
      ],
    },
    liberty: {
      label: "Liberty",
      color: "#A3B18A",
      words: [
        "freedom", "liberty", "free", "rights", "choice",
        "autonomy", "oppression", "tyranny", "censorship",
        "coercion", "consent", "voluntary", "independence",
        "sovereignty", "self-determination", "individual rights",
        "personal freedom", "civil liberties",
      ],
    },
  };

  // ── Rhetorical devices ────────────────────────────────────────────

  const RHETORIC = {
    loaded_language: {
      label: "Loaded Language",
      desc: "Emotionally charged words chosen to influence rather than inform",
      patterns: [
        /\b(regime|puppet|cronies|radical|extremist|zealot|fanatic)\b/gi,
        /\b(destroy|annihilate|obliterate|devastating|catastrophic)\b/gi,
        /\b(heroic|brave|courageous|fearless)\b/gi,
        /\b(mob|horde|swarm|flood|invasion|onslaught)\b/gi,
      ],
    },
    appeal_to_fear: {
      label: "Appeal to Fear",
      desc: "Using threat of harm to advance an argument",
      patterns: [
        /if.{5,40}(don't|fail|refuse).{5,40}(devastat|catastroph|destroy|collapse)/gi,
        /\b(threat|danger|risk|peril).{3,30}(grow|increas|escalat|worsen)/gi,
        /\b(nightmare|horror|terrif|alarming).{3,30}(scenario|prospect|possibilit|future)/gi,
      ],
    },
    slippery_slope: {
      label: "Slippery Slope",
      desc: "Suggesting one event will lead to a chain of negative consequences",
      patterns: [
        /if.{3,30}then.{3,30}(eventually|ultimately|inevitably|soon)/gi,
        /\b(lead to|result in|pave the way|open the door|set.{1,5}precedent).{3,40}(which|that|and then)/gi,
        /\bwhere.{3,20}(end|stop|draw the line)\b/gi,
      ],
    },
    false_dichotomy: {
      label: "False Dichotomy",
      desc: "Presenting only two options when more exist",
      patterns: [
        /\b(either.{3,40}or)\b/gi,
        /\b(the only.{3,20}(option|choice|way|solution|alternative))\b/gi,
        /\b(you('re| are).{3,15}(with us|against us))\b/gi,
        /\b(there (is|are) (only )?two (option|choice|path|way)s?)\b/gi,
      ],
    },
    emotional_anecdote: {
      label: "Anecdote Over Data",
      desc: "Using personal stories where statistical evidence would be more appropriate",
      patterns: [
        /\b(one (mother|father|family|child|woman|man|person).{10,60}(story|experience|struggle))\b/gi,
        /\b(imagine.{5,40}(you|your|a child|a family))\b/gi,
        /\b(put (a|your) face.{3,20}(on|to))\b/gi,
      ],
    },
    dehumanizing: {
      label: "Dehumanizing Language",
      desc: "Language that reduces people to less-than-human status",
      patterns: [
        /\b(animal|vermin|pest|parasite|cockroach|rat|plague|infestation|swarm|horde)\b/gi,
        /\b(breed|breeding|spawn|infest|contaminate)\b/gi,
      ],
    },
    appeal_to_authority: {
      label: "Appeal to Authority",
      desc: "Invoking unnamed or irrelevant authority to support claims",
      patterns: [
        /\b(experts? (say|agree|warn|believe|claim))\b/gi,
        /\b(studies? (show|prove|demonstrate|confirm|suggest))\b/gi,
        /\b(everyone knows|it is well known|as we all know)\b/gi,
        /\b(sources? (say|claim|reveal|confirm))\b/gi,
      ],
    },
  };

  // ── Evidence indicators ───────────────────────────────────────────

  const EVIDENCE = {
    named_source: /(?:said|told|stated|explained|argued|noted|wrote|according to)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){1,3})/g,
    anonymous_source: /\b(sources?\s(?:say|said|claim|told|reveal|close to|familiar with|who\s(?:spoke|declined|requested)))|(?:anonymous|unnamed)\s(?:source|official|insider)/gi,
    data_reference: /\b(\d+(?:\.\d+)?)\s*(%|percent|per\s*cent|million|billion|trillion|thousand)\b/gi,
    opposing_view: /\b(however|on the other hand|critics?\s(?:argue|say|point out|contend)|opponents?\s(?:argue|say|claim)|some\s(?:argue|disagree|contend)|conversely|in contrast|counter\s?argument|dissent)/gi,
    hyperlink: /<a\s[^>]*href/gi,
    quote: /[""\u201C\u201D][^""\u201C\u201D]{15,}[""\u201C\u201D]/g,
    speculation: /\b(could\sbe|might\sbe|may\shave|possibly|it\sis\sbelieved|rumou?red?|speculate|unconfirmed|alleged(?:ly)?|reportedly)\b/gi,
    primary_source: /\b(first-?hand|eyewitness|on the (scene|ground)|interviewed|spoke\s(to|with)|obtained\sby|reviewed\sby|seen\sby)\b/gi,
    secondary_source: /\b(reported\sby|according\sto\s(reports?|media)|other\s(outlets?|media)|citing|as\sreported)\b/gi,
  };

  // ── Context gap indicators ────────────────────────────────────────

  const CONTEXT_GAPS = {
    historical: {
      label: "Historical Background",
      description: "Important historical context may be missing",
      triggers: /\b(conflict|crisis|war|dispute|agreement|treaty|law|legislation|policy)\b/gi,
      absence: /\b(histor|dating back|since \d{4}|origin|root cause|precedent|previous|earlier|formerly)\b/gi,
    },
    economic: {
      label: "Economic Data",
      description: "Economic data could strengthen this analysis",
      triggers: /\b(econom|cost|spending|budget|fund|financ|tax|debt|deficit|growth|inflation|recession|poverty|wealth)\b/gi,
      absence: /\b(\d+(?:\.\d+)?\s*(?:%|percent|billion|million|trillion)|GDP|data\sshows?|statistics?|figure|according\sto\s(?:data|figures?))\b/gi,
    },
    opposing_position: {
      label: "Opposing Views",
      description: "Opposing perspectives may not be represented",
      triggers: /\b(controversial|debate|disputed|disagreement|divided|polariz)\b/gi,
      absence: /\b(however|on the other hand|critics|opponents|counter|alternative\sview|dissent|other\sside|in contrast)\b/gi,
    },
    international: {
      label: "International Comparison",
      description: "International context could add perspective",
      triggers: /\b(policy|reform|law|legislation|system|healthcare|education|election|regulation)\b/gi,
      absence: /\b(countries?|nations?|international|globally|worldwide|compared\sto|in\s(?:Europe|Asia|America|Canada|Australia|Japan|Germany|France))\b/gi,
    },
    statistical: {
      label: "Statistical Context",
      description: "Statistics may be presented without full context",
      triggers: /\b(\d+(?:\.\d+)?\s*(?:%|percent))\b/gi,
      absence: /\b(compared\sto|relative\sto|baseline|trend|over\stime|year.over.year|adjusted|per\scapita|context|proportion|rate)\b/gi,
    },
  };

  // ── Opinion vs factual tone ───────────────────────────────────────

  const OPINION_MARKERS = [
    "i think", "i believe", "in my view", "in my opinion",
    "we should", "we must", "we need to", "it is time to",
    "the real question is", "what really matters",
    "the truth is", "let me be clear", "make no mistake",
    "it's obvious", "anyone can see", "no reasonable person",
    "shameful", "disgraceful", "outrageous", "unacceptable",
    "brilliant", "wonderful", "remarkable", "outstanding",
  ];

  const FACTUAL_MARKERS = [
    "according to", "the report found", "data shows",
    "statistics indicate", "the study found", "researchers found",
    "officials confirmed", "the agency reported", "records show",
    "documents reveal", "figures released", "analysis shows",
    "measured at", "estimated at", "survey results",
  ];

  // ── AI / generated content indicators ─────────────────────────────

  const AI_INDICATORS = {
    patterns: [
      /\b(in today'?s (?:fast-?paced|ever-?changing|digital|modern) (?:world|landscape|era))\b/gi,
      /\b(it'?s (?:important|worth|crucial|essential) to (?:note|understand|remember|recognize))\b/gi,
      /\b((?:first and foremost|last but not least|at the end of the day|when all is said and done))\b/gi,
      /\b(in conclusion|to summarize|to sum up|overall|in summary)\b/gi,
      /\b(delve|utilize|leverage|facilitate|robust|comprehensive|streamline)\b/gi,
    ],
    threshold: 3,
  };

  // ── Utility: count keyword matches in text ────────────────────────

  function countMatches(text, wordList) {
    const lower = text.toLowerCase();
    let count = 0;
    for (const word of wordList) {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp("\\b" + escaped + "\\b", "gi");
      const matches = lower.match(re);
      if (matches) count += matches.length;
    }
    return count;
  }

  function countRegexMatches(text, regex) {
    const re = new RegExp(regex.source, regex.flags);
    const matches = text.match(re);
    return matches ? matches.length : 0;
  }

  function extractRegexMatches(text, regex) {
    const re = new RegExp(regex.source, regex.flags);
    return [...text.matchAll(re)].map(m => m[0]);
  }

  return {
    IDEOLOGY,
    EMOTION,
    CERTAINTY,
    MORAL_FOUNDATIONS,
    RHETORIC,
    EVIDENCE,
    CONTEXT_GAPS,
    OPINION_MARKERS,
    FACTUAL_MARKERS,
    AI_INDICATORS,
    countMatches,
    countRegexMatches,
    extractRegexMatches,
  };
})();
