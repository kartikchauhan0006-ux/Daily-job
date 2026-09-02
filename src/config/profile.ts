/**
 * Candidate profile — the single tuning surface for the whole pipeline.
 *
 * Everything about "what is a relevant job for me" lives here. The filter,
 * the relevance scorer and the ranker all read from this file, so tuning
 * behaviour never means touching pipeline code.
 *
 * The *evidence* behind these settings lives in `resume.ts`. This file turns
 * that evidence into regexes, tokens and weights. If you are adding a skill or
 * a domain, add it there — it flows through automatically.
 */

import {
  RESUME_SKILLS,
  RESUME_DOMAINS,
  type ResumeDomain,
} from './resume.js';

// ── Experience target ─────────────────────────────────────────────────────────

/**
 * Target band, set deliberately rather than derived from `currentYoe()`.
 *
 * At ~3.6 years of experience the realistic sweet spot is a 3–5 year posting:
 * SDE-2 / Engineer II / mid-level. Anything asking 7+ wants a different
 * candidate, and anything below 3 is a step backwards.
 */
export const TARGET_MIN_YOE = 3;
export const TARGET_MAX_YOE = 5;

/**
 * Tolerance applied before *rejecting* on years-of-experience.
 *
 * Combined with TARGET_MAX_YOE this sets the hard ceiling at 6, so a
 * "6+ years" posting is a stretch that still gets a look while "7+ years" is
 * dropped. Previously the slack was 3 on a max of 6, so a "9+ years" posting
 * cleared the filter and then wasted a digest slot.
 */
export const YOE_REJECT_SLACK = 1;

/** Hard ceiling used by the filter. Exposed so tests can assert on it. */
export const YOE_CEILING = TARGET_MAX_YOE + YOE_REJECT_SLACK;

// ── Role families ─────────────────────────────────────────────────────────────

/**
 * TIER 1 — the title alone proves this is a frontend role *on this résumé*.
 * Scores full role points with no corroboration needed.
 *
 * Vue, Angular and Svelte used to live here and no longer do. This is a
 * React/Next.js résumé and names no other SPA framework, so a "Senior Angular
 * Developer" title was collecting the same 28/28 role points as a React one.
 * They are tier 2 now, and carry a `FRAMEWORK_MISMATCH` penalty on top.
 */
export const TITLE_TIER1: RegExp[] = [
  /\bfront[\s-]?end\b/,
  /\breact(\.js)?\b/,
  /\bnext(\.js)?\b/,
  /\bui\s+(engineer|developer|dev)\b/,
  /\bux\s+engineer\b/,
  /\bweb\s+(engineer|developer|dev)\b/,
  /\bdesign\s+(engineer|technologist)\b/,
  /\bdesign\s+systems?\b/,
  /\b(java|type)script\s+(engineer|developer|dev)\b/,
  /\bweb\s+platform\b/,
  /\bclient[\s-]?side\b/,
];

/**
 * TIER 2 — the title is plausibly frontend but ambiguous. These need
 * corroborating frontend signals in the description to score well.
 * This tier is what recovers the "Software Engineer" roles that are
 * really React roles, and now also holds the non-React SPA frameworks.
 */
export const TITLE_TIER2: RegExp[] = [
  /\bfull[\s-]?stack\b/,
  /\bsoftware\s+(engineer|developer|dev)\b/,
  /\bsoftware\s+development\s+engineer\b/,
  /\bsde\b/,
  /\bswe\b/,
  /\bproduct\s+engineer\b/,
  /\bapplication\s+(engineer|developer)\b/,
  /\bgrowth\s+engineer\b/,
  /\bplatform\s+engineer\b/,
  /\bmember\s+of\s+technical\s+staff\b/,
  /\bengineer\s*(i{1,3}|iv|[1-4])\b/,
  /\bdeveloper\s*(i{1,3}|iv|[1-4])\b/,
  /\bmts\b/,
  // Off-stack SPA frameworks: real frontend work, wrong framework.
  /\bvue(\.js)?\b/,
  /\bangular\b/,
  /\bsvelte\b/,
  /\bember(\.js)?\b/,
];

// ── Framework mismatch ────────────────────────────────────────────────────────

/**
 * Frontend frameworks the résumé cannot claim. Real frontend roles, so never
 * hard-rejected — a JD reading "React, Vue or Angular" should still surface —
 * but they must not outrank an equivalent React posting.
 *
 * All four are penalised equally. Angular briefly carried a lighter −5 on the
 * grounds that the résumé listed it under "Familiar"; that claim has since been
 * dropped from `resume.ts`, and with it the justification. Scoring Angular as
 * both a claimable skill and a title penalty was contradictory anyway.
 */
export const FRAMEWORK_MISMATCH: Array<{ pattern: RegExp; points: number; label: string }> = [
  { pattern: /\bvue(\.js)?\b/, points: -8, label: 'Vue' },
  { pattern: /\bsvelte(kit)?\b/, points: -8, label: 'Svelte' },
  { pattern: /\bember(\.js)?\b/, points: -8, label: 'Ember' },
  { pattern: /\bangular(js)?\b/, points: -8, label: 'Angular' },
];

// ── Frontend corroboration markers ────────────────────────────────────────────

/**
 * STRONG markers — a single one of these all but proves the posting is
 * frontend work. Nothing here appears routinely in a backend JD.
 */
export const FRONTEND_STRONG: string[] = [
  'react', 'react.js', 'reactjs', 'next.js', 'nextjs', 'front-end', 'frontend',
  'front end', 'redux', 'tailwind', 'jsx', 'tsx', 'styled-components',
  'design system', 'design systems', 'component library', 'storybook',
  'web vitals', 'core web vitals', 'lighthouse', 'ssr', 'server-side rendering',
  'static site generation', 'ssg', 'single page application', 'spa',
  'css-in-js', 'vue', 'angular', 'svelte', 'user interface', 'ui/ux',
];

/**
 * WEAK markers — suggestive, but every one of these turns up in backend and
 * infrastructure postings too. Counting them at face value is what let a pure
 * Go service role with "REST API" and "browser" in the text clear the filter.
 */
export const FRONTEND_WEAK: string[] = [
  'javascript', 'typescript', 'css', 'html', 'scss', 'sass', 'dom', 'browser',
  'responsive', 'accessibility', 'webpack', 'vite', 'graphql', 'rest api',
  'web application', 'web app', 'ui', 'cross-browser', 'seo', 'figma',
];

/** Every marker, strong and weak. Kept for callers that just want a total. */
export const FRONTEND_MARKERS: string[] = [...FRONTEND_STRONG, ...FRONTEND_WEAK];

/**
 * Filter gate: a posting must clear at least one of these to be considered
 * frontend work at all. Replaces a flat "any 2 markers" rule.
 */
export const FRONTEND_GATE = { minStrong: 1, minWeak: 4 } as const;

/**
 * Weighted signal thresholds used by the scorer, where a strong marker counts
 * 1.0 and a weak one 0.5. STRONG is "definitely a frontend job"; WEAK is
 * "there is some frontend content here".
 */
export const FRONTEND_MARKER_STRONG = 6;
export const FRONTEND_MARKER_WEAK = 3;

// ── Skills ────────────────────────────────────────────────────────────────────

export interface SkillWeight {
  /** Matched as a whole word/phrase, case-insensitive. */
  term: string;
  points: number;
  /** Optional extra aliases that score the same. */
  aliases?: string[];
}

/**
 * Derived straight from the résumé, so a skill can never be scored here
 * without evidence backing it. Add skills in `resume.ts`.
 *
 * One removal worth noting: `typescript` used to carry the alias `ts`, which
 * matched any bare "ts" token in a description for no benefit.
 */
export const SKILLS: SkillWeight[] = RESUME_SKILLS.map((s) => ({
  term: s.term,
  points: s.points,
  ...(s.aliases ? { aliases: s.aliases } : {}),
}));

/**
 * Realistic ceiling for the skills component, not the theoretical maximum, so a
 * solid React/TypeScript/Next.js posting reaches full marks without naming
 * every tracked technology.
 *
 * Re-checked after the testing and Angular skills were removed (9 points left
 * the awardable pool, 122 -> 113). No change needed: a typical React JD already
 * earns 39 and a strong one 65, both well past 34. The only postings that lost
 * ground are test-heavy and Angular ones, which is the point.
 */
export const SKILL_SATURATION = 34;

/** Legacy / off-profile stacks. Penalised, never hard-rejected. */
export const SKILL_PENALTIES: SkillWeight[] = [
  { term: 'php', points: -6, aliases: ['laravel', 'drupal'] },
  { term: 'wordpress', points: -6 },
  { term: 'jquery', points: -4 },
  { term: 'angularjs', points: -3 },
  { term: 'sharepoint', points: -6 },
  { term: 'salesforce', points: -5, aliases: ['apex', 'lightning web components'] },
  { term: 'ruby on rails', points: -2 },
  { term: '.net', points: -3, aliases: ['asp.net', 'c#'] },
];

// ── Domain affinity ───────────────────────────────────────────────────────────

/**
 * Industries and product shapes the résumé has genuine bullets for. Re-exported
 * from `resume.ts` so the ranker has one import surface.
 */
export const DOMAIN_AFFINITY: ResumeDomain[] = RESUME_DOMAINS;

// ── Hard-reject: not an individual-contributor engineering role ───────────────

export const REJECT_NON_IC: RegExp[] = [
  /\bmanager\b/,
  /\bdirector\b/,
  /\bhead\s+of\b/,
  /\bvice\s+president\b/,
  /\bvp[,\s]/,
  /\bchief\b/,
  /\bcto\b/,
  /\bpresident\b/,
  // "Lead" is kept (a Lead IC role is in range) but "Leader" is not.
  /\bleader\b/,
  /\bleadership\b/,
];

/** Wrong seniority band for a 3–5 YOE engineer. */
export const REJECT_SENIORITY: RegExp[] = [
  /\bintern(ship)?\b/,
  /\bgraduate\b/,
  /\bnew\s+grad(uate)?\b/,
  /\bcampus\b/,
  /\bfresher\b/,
  /\btrainee\b/,
  /\bapprentice\b/,
  /\bjunior\b/,
  /\bjr\.?\b/,
  /\bentry[\s-]?level\b/,
  /\bassociate\s+(software|frontend|front[\s-]end|web|ui)\b/,
  // Level-1 titles: below band, and previously invisible. `TITLE_TIER2`
  // explicitly admits "engineer [1-4]", so "Software Engineer I" and "SDE-1"
  // cleared the filter and were then scored as `unspecified` seniority (0.7
  // fit) — a below-band role competing for a digest slot on equal terms.
  /\b(software\s+)?(engineer|developer|programmer)\s*[-–]?\s*(i|1)\b/,
  /\b(sde|swe|se)\s*[-–]?\s*(i|1)\b/,
  // "Staff Engineer"/"Principal Engineer" want 8-10+ YOE.
  // Note: "Member of Technical Staff" is deliberately NOT matched here.
  /\bstaff\s+[\w\s]*?(engineer|developer|swe)\b/,
  /\bprincipal\b/,
  /\bdistinguished\b/,
  /\bfellow\b/,
  /\barchitect\b/,
];

/** Non-engineering functions. */
export const REJECT_NON_ENGINEERING: RegExp[] = [
  /\brecruit(er|ing)\b/,
  /\btalent\s+(acquisition|partner|pool)\b/,
  /\b(account|sales)\s+(executive|manager|representative)\b/,
  /\bbusiness\s+development\b/,
  /\bcustomer\s+(success|support)\b/,
  /\bmarketing\b/,
  /\bcontent\s+(writer|strategist)\b/,
  /\bcopywriter\b/,
  /\baccountant\b/,
  /\bbookkeep/,
  /\bpayroll\b/,
  /\blegal\s+counsel\b/,
  /\bparalegal\b/,
  /\boffice\s+manager\b/,
  /\bexecutive\s+assistant\b/,
  // Found live in the corpus: "Administrative Coordinator" and
  // "Administrative Business Partner" at Stripe both cleared the filter,
  // because `/\badministrator\b/` in REJECT_DOMAIN_HARD does not match
  // "administrative", and nothing matched "coordinator" at all.
  /\badministrative\b/,
  /\bcoordinator\b/,
  /\bcounsel\b/,
  /\bnurse\b/,
  /\bdriver\b/,
  /\bcleaner\b/,
  /\btechnician\b/,
  /\bwarehouse\b/,
  /\bproduct\s+manager\b/,
  /\bprogram\s+manager\b/,
  /\bproject\s+manager\b/,
  /\bscrum\s+master\b/,
  /\bdata\s+(analyst|entry)\b/,
  /\bfinancial\s+analyst\b/,
  // Any flavour of analyst. The two specific patterns above missed
  // "GRC Analyst", "Senior Deal Desk Analyst", "Senior Product Analyst",
  // "Business Analyst IT" and "Sales Strategy & Operations Analyst", all of
  // which were live in the corpus and all of which passed the filter.
  /\banalyst\b/,
  /\banalyste\b/,
  /\bspecialist\b/,
  /\bgeneralist\b/,
  /\bproduct\s+operations\b/,
  /\bsolutions?\s+(architect|engineer|consultant)\b/,
  /\bsales\s+engineer\b/,
  /\bpre[\s-]?sales\b/,
  /\benablement\b/,
  /\bimplementation\s+(engineer|consultant)\b/,
  /\bforward[\s-]?deployed\b/,
  /\bsupport\s+engineer\b/,
  /\btechnical\s+(support|escalations)\b/,
  /\bescalations\b/,
  // Developer relations is a communications role, not an IC frontend one.
  // These only ever failed the frontend-signal gate by accident — a DevRel
  // posting with a React-heavy description would have scored well.
  /\bdeveloper\s+(advocate|relations)\b/,
  /\bdevrel\b/,
  /\bevangelist\b/,
  /\bcommunity\s+manager\b/,
  // Designers, but never "design engineer" / "design systems engineer"
  /\b(product|visual|brand|graphic|ux|ui)\s+designer\b/,
];

/**
 * Wrong engineering domain, stated unambiguously in the TITLE. No amount of
 * frontend vocabulary in the description redeems these — almost every JD at a
 * product company name-drops React somewhere, so a redeemable rule let
 * "Software Engineer - C++", "Senior Backend Software Engineer" and
 * "Senior Data Engineer" through with scores in the 60s and 70s.
 *
 * Matched against the title only, so a full-stack role whose description
 * discusses backend work is unaffected.
 */
export const REJECT_DOMAIN_HARD: RegExp[] = [
  /\bback[\s-]?end\b/,
  /\bdata\s+(engineer|scientist|architect)\b/,
  /\bmachine\s+learning\b/,
  /\b(ml|ai)\s+(engineer|scientist)\b/,
  /\bdeep\s+learning\b/,
  /\bapplied\s+(ai|ml|science)\b/,
  /\bresearch\s+(scientist|engineer)\b/,
  /\bdevops\b/,
  /\bsite\s+reliability\b/,
  /\bsre\b/,
  /\binfrastructure\s+engineer\b/,
  /\bcloud\s+engineer\b/,
  /\bembedded\b/,
  /\bfirmware\b/,
  /\bhardware\b/,
  /\bqa\s+(engineer|analyst)\b/,
  /\b(test|automation)\s+engineer\b/,
  /\bquality\s+(engineer|assurance)\b/,
  /\bsecurity\s+engineer\b/,
  /\bnetwork\s+engineer\b/,
  /\bdatabase\s+(engineer|administrator)\b/,
  /\bsalesforce\b/,
  /\bsap\b/,
  /\b(ms\s+)?dynamics(\s+365)?\b/,
  /\badministrator\b/,
  /\bcompiler\b/,
  /\bgame\s+(engineer|developer)\b/,
  /\bunity\b/,
  /\bunreal\b/,
  // No trailing \b: it can never match after '+', so /\bc\+\+\b/ silently
  // failed and let "Software Engineer - C++" through with a score of 68.
  /\bc\+\+/,
  /\bgo(lang)?\s+(engineer|developer)\b/,
  /\b(rust|java|python|scala|elixir|ruby|php|\.net|c#)\s+(engineer|developer)\b/,
  /\bsystems?\s+engineer\b/,
  /\boperations\s+engineer\b/,
  // Native mobile is a separate discipline. These were previously "soft" and
  // got redeemed by incidental React mentions — "Lead Software Engineer -
  // Mobile (Android)" scored 76 and ranked above real web roles.
  /\bios\b/,
  /\bandroid\b/,
  /\bflutter\b/,
  /\bkotlin\b/,
  /\bswift(ui)?\b/,
];

/**
 * Adjacent domains that a React web engineer could plausibly cross into.
 * These reject only when the description carries too little frontend signal,
 * so a mobile role built largely in React and TypeScript still gets a look —
 * it is just scored lower.
 */
export const REJECT_DOMAIN_SOFT: RegExp[] = [
  // React Native is React and TypeScript, so it stays redeemable — but it is
  // scored down in the ranker so it never outranks equivalent web roles.
  /\breact\s+native\b/,
  /\bmobile\s+(engineer|developer|apps?)\b/,
  /\bcross[\s-]?platform\b/,
];

/** Titles that are adjacent rather than on-profile, scored down not removed. */
export const ADJACENT_PENALTY: RegExp[] = [
  /\breact\s+native\b/,
  /\bmobile\b/,
  /\bback[\s-]?end\b/,
];

/** Points deducted per adjacent-domain signal in the title. */
export const ADJACENT_PENALTY_POINTS = -12;

/** Floor on the total penalty, so one bad JD cannot zero an otherwise good match. */
export const MAX_PENALTY = -20;

// ── Location eligibility (candidate is based in Gurgaon, Delhi NCR) ──────────

/**
 * Home metro. A role here needs no relocation, which is materially different
 * from a role in Bengaluru — the old flat `india` class treated them as
 * identical and let Bangalore postings crowd out NCR ones on raw score.
 */
export const INDIA_PREFERRED_TOKENS: string[] = [
  'gurgaon', 'gurugram', 'noida', 'greater noida', 'delhi', 'new delhi',
  'ncr', 'delhi ncr', 'faridabad', 'ghaziabad', 'sonipat', 'manesar',
];

/** Other Indian metros — applicable, but they imply relocation. */
export const INDIA_OTHER_TOKENS: string[] = [
  'bangalore', 'bengaluru', 'hyderabad', 'pune', 'mumbai', 'navi mumbai',
  'thane', 'chennai', 'kolkata', 'ahmedabad', 'jaipur', 'indore', 'kochi',
  'cochin', 'coimbatore', 'trivandrum', 'thiruvananthapuram', 'chandigarh',
  'mohali', 'mysore', 'mysuru', 'nagpur', 'vadodara', 'bhubaneswar',
  'visakhapatnam', 'lucknow', 'goa',
];

/** Country-level tokens with no city attached. */
export const INDIA_COUNTRY_TOKENS: string[] = ['india', 'ind', 'bharat'];

/** Everything that means "this posting is in India". */
export const INDIA_TOKENS: string[] = [
  ...INDIA_PREFERRED_TOKENS,
  ...INDIA_OTHER_TOKENS,
  ...INDIA_COUNTRY_TOKENS,
];

/** Remote postings open to India / everyone. */
export const REMOTE_OPEN_TOKENS: string[] = [
  'worldwide', 'anywhere', 'global', 'international', 'any location',
  'asia', 'apac', 'india', 'emea', 'gmt+5', 'ist',
];

/** Remote postings fenced to a region that excludes India. */
export const REMOTE_RESTRICTED_TOKENS: string[] = [
  'united states', 'usa', 'u.s.', 'us only', 'us-only', 'americas', 'canada',
  'latam', 'brazil', 'mexico', 'europe', 'european', 'uk', 'united kingdom',
  'germany', 'poland', 'portugal', 'spain', 'france', 'netherlands', 'ireland',
  'australia', 'new zealand', 'japan', 'singapore', 'philippines', 'argentina',
];

export const REMOTE_TOKENS: string[] = ['remote', 'work from home', 'wfh', 'distributed', 'anywhere'];

export const ONSITE_ONLY_TOKENS: string[] = [
  'on-site only', 'onsite only', 'in-office required', 'no remote', 'in office 5 days',
];

// ── Score weights (must sum to 100) ──────────────────────────────────────────

/**
 * Re-balanced to make room for `domain`, which the pipeline previously had no
 * concept of. Role and skills each gave up 2–3 points; the ordering of the
 * components is otherwise unchanged.
 */
export const WEIGHTS = {
  role: 26,
  skills: 24,
  seniority: 15,
  location: 22,
  domain: 8,
  recency: 5,
} as const;

/**
 * Components the AI matcher is allowed to judge. Everything else stays
 * deterministic, so an LLM can never overrule India eligibility or the
 * experience band. See `matching/aiMatcher.ts`.
 */
export const AI_JUDGED_WEIGHT = WEIGHTS.role + WEIGHTS.skills + WEIGHTS.domain;
