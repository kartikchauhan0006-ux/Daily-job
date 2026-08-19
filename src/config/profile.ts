/**
 * Candidate profile — the single tuning surface for the whole pipeline.
 *
 * Everything about "what is a relevant job for me" lives here. The filter,
 * the relevance scorer and the ranker all read from this file, so tuning
 * behaviour never means touching pipeline code.
 */

// ── Experience target ─────────────────────────────────────────────────────────

export const TARGET_MIN_YOE = 3;
export const TARGET_MAX_YOE = 6;

/**
 * Tolerance applied before *rejecting* on years-of-experience.
 * A "7+ years" posting is a stretch, not a disqualification; "12+ years" is.
 */
export const YOE_REJECT_SLACK = 3;

// ── Role families ─────────────────────────────────────────────────────────────

/**
 * TIER 1 — the title alone proves this is a frontend role.
 * Scores full role points with no corroboration needed.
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
  /\bvue(\.js)?\b/,
  /\bangular\b/,
  /\bsvelte\b/,
];

/**
 * TIER 2 — the title is plausibly frontend but ambiguous. These need
 * corroborating frontend signals in the description to score well.
 * This tier is what recovers the "Software Engineer" roles that are
 * really React roles.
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
];

// ── Frontend corroboration markers ────────────────────────────────────────────

/**
 * Distinct frontend signals counted in the job description. Used to promote
 * ambiguous (tier 2/3) titles and to prove a wrong-domain-looking job is
 * actually frontend work.
 */
export const FRONTEND_MARKERS: string[] = [
  'react', 'react.js', 'reactjs', 'next.js', 'nextjs', 'typescript',
  'javascript', 'front-end', 'frontend', 'front end', 'vue', 'angular',
  'svelte', 'redux', 'tailwind', 'css', 'html', 'scss', 'sass',
  'design system', 'component library', 'single page application', 'spa',
  'web application', 'browser', 'dom', 'responsive', 'accessibility',
  'storybook', 'webpack', 'vite', 'user interface', 'ui/ux', 'web vitals',
  'server-side rendering', 'ssr', 'graphql', 'rest api', 'jsx', 'styled-components',
];

/** How many distinct frontend markers count as "definitely a frontend job". */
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

export const SKILLS: SkillWeight[] = [
  // Core stack — these define the profile
  { term: 'react', points: 10, aliases: ['react.js', 'reactjs'] },
  { term: 'typescript', points: 9, aliases: ['ts'] },
  { term: 'next.js', points: 7, aliases: ['nextjs'] },
  { term: 'javascript', points: 5, aliases: ['es6', 'ecmascript'] },
  // Strongly preferred
  { term: 'graphql', points: 4, aliases: ['apollo'] },
  { term: 'react query', points: 4, aliases: ['tanstack query', 'react-query'] },
  { term: 'testing library', points: 4, aliases: ['react testing library'] },
  { term: 'redux', points: 3, aliases: ['redux toolkit', 'rtk'] },
  { term: 'tailwind', points: 3, aliases: ['tailwindcss'] },
  { term: 'storybook', points: 3 },
  { term: 'jest', points: 3 },
  { term: 'vitest', points: 3 },
  { term: 'playwright', points: 3, aliases: ['cypress'] },
  { term: 'design system', points: 3, aliases: ['design systems', 'component library'] },
  // Good to have
  { term: 'zustand', points: 2, aliases: ['mobx', 'recoil', 'jotai'] },
  { term: 'accessibility', points: 2, aliases: ['wcag', 'a11y', 'aria'] },
  { term: 'node.js', points: 2, aliases: ['nodejs'] },
  { term: 'webpack', points: 2, aliases: ['rollup', 'esbuild', 'turbopack'] },
  { term: 'vite', points: 2 },
  { term: 'styled-components', points: 2, aliases: ['css-in-js', 'emotion'] },
  { term: 'scss', points: 2, aliases: ['sass', 'less'] },
  { term: 'web vitals', points: 2, aliases: ['core web vitals', 'lighthouse'] },
  { term: 'micro frontend', points: 2, aliases: ['micro-frontend', 'module federation'] },
  { term: 'server-side rendering', points: 2, aliases: ['ssr', 'static site generation', 'ssg'] },
  { term: 'monorepo', points: 1, aliases: ['turborepo', 'nx'] },
  { term: 'html', points: 1 },
  { term: 'css', points: 1 },
];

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

/** Wrong seniority band for a 3–6 YOE engineer. */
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
  /\btalent\s+(acquisition|partner)\b/,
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
  /\bsolutions?\s+(architect|engineer|consultant)\b/,
  /\bsales\s+engineer\b/,
  /\bpre[\s-]?sales\b/,
  /\benablement\b/,
  /\bimplementation\s+(engineer|consultant)\b/,
  /\bforward[\s-]?deployed\b/,
  /\bsupport\s+engineer\b/,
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
 * These reject only when the description carries fewer than
 * FRONTEND_MARKER_WEAK frontend signals, so a mobile role built largely in
 * React and TypeScript still gets a look — it is just scored lower.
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

// ── Location eligibility (candidate is based in India) ────────────────────────

export const INDIA_TOKENS: string[] = [
  'india',
  // Bare ISO code, as it appears in SmartRecruiters' remote location labels.
  'ind', 'bangalore', 'bengaluru', 'gurgaon', 'gurugram', 'delhi', 'ncr',
  'noida', 'hyderabad', 'pune', 'mumbai', 'chennai', 'kolkata', 'ahmedabad',
  'jaipur', 'indore', 'kochi', 'coimbatore', 'trivandrum', 'chandigarh',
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

export const WEIGHTS = {
  role: 28,
  skills: 27,
  seniority: 17,
  location: 23,
  recency: 5,
} as const;
