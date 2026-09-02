/**
 * Machine-readable résumé facts for Kartik Kumar Chauhan.
 *
 * This is the *upstream* of `profile.ts`. Everything here is a claim the
 * résumé can actually back up; `profile.ts` turns those claims into the
 * regexes, weights and thresholds the pipeline runs on.
 *
 * Why the split: previously the profile encoded preferences that the résumé
 * did not support — Vue and Svelte scored full marks as "frontend" titles
 * despite never appearing on the résumé, and the experience band was a static
 * 3–6 that had to be remembered and bumped by hand. Keeping the evidence
 * separate from the tuning makes it obvious when the two have drifted apart.
 *
 * When the résumé changes, edit this file. `profile.ts` should rarely need it.
 */

// ── Career timeline ──────────────────────────────────────────────────────────

/** First day of the first full-time role (Antino Labs, Associate SDE). */
export const CAREER_START = new Date('2023-02-01T00:00:00Z');

/**
 * Years of professional experience as of now, to one decimal.
 *
 * Derived rather than hardcoded so log lines, e-mail copy and the AI matcher
 * prompt cannot go stale. Note that the *target band* in `profile.ts` is set
 * deliberately and is NOT computed from this — a candidate applies to a range
 * around their experience, not exactly at it.
 */
export function currentYoe(now: Date = new Date()): number {
  const years = (now.getTime() - CAREER_START.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  return Math.round(Math.max(0, years) * 10) / 10;
}

// ── Base location ────────────────────────────────────────────────────────────

/**
 * Where the candidate lives. Roles inside this metro need no relocation, which
 * is why `profile.ts` splits India into a preferred and an other tier.
 */
export const BASE_LOCATION = {
  city: 'Gurgaon',
  metro: 'Delhi NCR',
  country: 'India',
} as const;

// ── Skills ───────────────────────────────────────────────────────────────────

/**
 * How defensible a claim on this technology is in an interview.
 *
 *   expert   — shipped it as the primary tool, can be grilled on internals
 *   strong   — shipped it repeatedly on production work
 *   working  — used it as a supporting tool on real projects
 *   familiar — the résumé's own "Familiar:" line; enough to discuss, not to own
 */
export type Proficiency = 'expert' | 'strong' | 'working' | 'familiar';

export interface ResumeSkill {
  term: string;
  aliases?: string[];
  proficiency: Proficiency;
  /**
   * Points awarded when a job description asks for this. Not the same thing as
   * proficiency: it is proficiency *times* how much the term discriminates a
   * good match from a bad one. "javascript" is expert-level but appears in
   * nearly every JD, so it earns less than "next.js".
   */
  points: number;
  /** Where on the résumé this is evidenced. Documentation only. */
  evidence?: string;
}

export const RESUME_SKILLS: ResumeSkill[] = [
  // ── Core stack — these define the profile ─────────────────────────────────
  { term: 'react', aliases: ['react.js', 'reactjs'], proficiency: 'expert', points: 10, evidence: 'OASYS, HCL Healthcare, OptionGenie' },
  { term: 'typescript', proficiency: 'expert', points: 9, evidence: 'OASYS, NEXIZO, ELCHEMY' },
  { term: 'next.js', aliases: ['nextjs'], proficiency: 'expert', points: 7, evidence: 'NEXIZO, ELCHEMY — SSR/SSG' },
  { term: 'javascript', aliases: ['es6', 'ecmascript'], proficiency: 'expert', points: 5, evidence: 'all roles' },

  // ── State management — a genuine specialism on this résumé ────────────────
  { term: 'redux', aliases: ['redux toolkit'], proficiency: 'expert', points: 5, evidence: 'OASYS — global state, re-render control' },
  { term: 'rtk query', aliases: ['redux toolkit query', 'rtk-query'], proficiency: 'strong', points: 4, evidence: 'OASYS' },
  { term: 'redux-saga', aliases: ['redux saga'], proficiency: 'strong', points: 3, evidence: 'OASYS' },

  // ── Performance & SEO — the strongest differentiator on the résumé ────────
  { term: 'web vitals', aliases: ['core web vitals', 'lighthouse', 'lcp', 'cls', 'ttfb', 'fcp'], proficiency: 'strong', points: 4, evidence: 'NEXIZO — LCP<1.8s, CLS 0' },
  { term: 'seo', aliases: ['search engine optimization', 'technical seo'], proficiency: 'strong', points: 3, evidence: 'NEXIZO — 100/100 SEO' },
  { term: 'server-side rendering', aliases: ['ssr', 'static site generation', 'ssg', 'isr'], proficiency: 'strong', points: 3, evidence: 'NEXIZO, ELCHEMY' },
  { term: 'structured data', aliases: ['json-ld', 'jsonld', 'schema.org'], proficiency: 'working', points: 2, evidence: 'NEXIZO' },

  // ── Component architecture & styling ──────────────────────────────────────
  { term: 'design system', aliases: ['design systems', 'component library'], proficiency: 'strong', points: 4, evidence: 'OASYS — 10+ reusable components' },
  { term: 'tailwind', aliases: ['tailwindcss'], proficiency: 'strong', points: 3 },
  { term: 'scss', aliases: ['sass', 'less'], proficiency: 'strong', points: 2 },
  { term: 'styled-components', aliases: ['css-in-js', 'emotion'], proficiency: 'working', points: 2 },
  { term: 'custom hooks', aliases: ['react hooks'], proficiency: 'expert', points: 2, evidence: 'listed skill: Hooks, Custom Hooks' },
  { term: 'storybook', proficiency: 'working', points: 2 },

  // ── Real-time — Elchemy CRM and OptionGenie both hinge on this ────────────
  { term: 'websocket', aliases: ['websockets', 'socket.io', 'web sockets'], proficiency: 'strong', points: 3, evidence: 'ELCHEMY notifications, OptionGenie live market data' },
  { term: 'real-time', aliases: ['realtime', 'live data'], proficiency: 'strong', points: 2, evidence: 'OptionGenie' },

  // ── Data-heavy UI ─────────────────────────────────────────────────────────
  { term: 'data visualization', aliases: ['charts', 'charting', 'd3', 'd3.js', 'recharts', 'chart.js'], proficiency: 'working', points: 2, evidence: 'OptionGenie price ladders/charts, ELCHEMY analytics dashboard' },
  { term: 'drag and drop', aliases: ['drag-and-drop', 'dnd-kit', 'react-dnd'], proficiency: 'working', points: 1, evidence: 'OptionGenie resizing' },
  { term: 'rbac', aliases: ['role-based access control', 'role based access'], proficiency: 'working', points: 2, evidence: 'ELCHEMY — 8 roles' },

  // ── Backend-adjacent — real but supporting ────────────────────────────────
  { term: 'node.js', aliases: ['nodejs'], proficiency: 'working', points: 2 },
  { term: 'express', aliases: ['express.js', 'expressjs'], proficiency: 'working', points: 2, evidence: 'NEXIZO' },
  { term: 'strapi', proficiency: 'strong', points: 3, evidence: 'NEXIZO — restructured CMS with caching' },
  { term: 'headless cms', aliases: ['contentful', 'sanity', 'content management system'], proficiency: 'working', points: 2 },
  { term: 'graphql', aliases: ['apollo'], proficiency: 'working', points: 3 },
  { term: 'rest api', aliases: ['restful api'], proficiency: 'strong', points: 2, evidence: 'listed: REST API Development' },
  { term: 'sql', proficiency: 'working', points: 1 },
  { term: 'payment gateway', aliases: ['payment integration', 'razorpay', 'paytm'], proficiency: 'working', points: 2, evidence: 'HCL Healthcare — Paytm' },

  // ── Tooling ───────────────────────────────────────────────────────────────
  { term: 'webpack', aliases: ['rollup', 'esbuild', 'turbopack'], proficiency: 'working', points: 2 },
  { term: 'vite', proficiency: 'working', points: 2 },
  { term: 'babel', proficiency: 'working', points: 1 },
  { term: 'monorepo', aliases: ['turborepo', 'nx'], proficiency: 'working', points: 1 },
  { term: 'micro frontend', aliases: ['micro-frontend', 'module federation'], proficiency: 'working', points: 2 },
  { term: 'accessibility', aliases: ['wcag', 'a11y', 'aria'], proficiency: 'working', points: 2 },
  { term: 'html', proficiency: 'expert', points: 1 },
  { term: 'css', proficiency: 'expert', points: 1 },

  // Testing is deliberately absent. A job that demands ownership of a test
  // suite is not a better match for this résumé than one that does not, so
  // scoring `jest` / `testing library` / `playwright` only added noise —
  // it rewarded postings for a requirement the candidate would not lead on.

  // ── "Familiar:" line — enough to not be a blocker, never a selling point ──
  // Angular is deliberately NOT here. Claiming it earned an Angular posting
  // skill points while `FRAMEWORK_MISMATCH` was simultaneously penalising the
  // title, which is self-contradictory. This résumé is React-only; an Angular
  // role is off-stack, full stop.
  { term: 'java', proficiency: 'familiar', points: 1 },
  { term: 'spring boot', proficiency: 'familiar', points: 1 },

  // ── Not on the résumé at all, but adjacent enough to be worth a point ─────
  { term: 'zustand', aliases: ['mobx', 'recoil', 'jotai'], proficiency: 'familiar', points: 2 },
];

// ── Domain experience ────────────────────────────────────────────────────────

export interface ResumeDomain {
  key: string;
  /** Matched as whole words/phrases against the job's title + description. */
  terms: string[];
  /** 0–1 multiplier on the domain component of the score. */
  affinity: number;
  evidence: string;
}

/**
 * Industries and product shapes the candidate has actually shipped in.
 *
 * This is the highest-signal thing on the résumé and the pipeline ignored it
 * entirely: a "Frontend Engineer, Trading Platform" role and a generic
 * brochure-site role scored identically. When a JD lands in one of these
 * domains, the résumé bullets map onto it one-for-one.
 */
export const RESUME_DOMAINS: ResumeDomain[] = [
  {
    key: 'b2b-commerce-ops',
    terms: [
      'b2b', 'supply chain', 'procurement', 'logistics', 'erp', 'inventory',
      'warehouse', 'fulfilment', 'fulfillment', 'commerce', 'distribution',
      'rfp', 'stock management', 'workflow automation', 'operations platform',
    ],
    affinity: 1.0,
    evidence: 'OASYS at OfBusiness — bulk delivery, stock adjustment, RFP; 500+ hours saved',
  },
  {
    key: 'internal-tools-dashboards',
    terms: [
      'internal tools', 'internal tooling', 'admin panel', 'admin portal',
      'dashboard', 'crm', 'back office', 'back-office', 'analytics dashboard',
      'data table', 'data grid', 'reporting', 'operations tooling',
    ],
    affinity: 1.0,
    evidence: 'OASYS ops tooling; ELCHEMY CRM with RBAC and analytics dashboard',
  },
  {
    key: 'fintech-trading',
    terms: [
      'fintech', 'trading', 'brokerage', 'derivatives', 'f&o', 'options trading',
      'equities', 'market data', 'order book', 'payments', 'payment gateway',
      'lending', 'neobank', 'wealth management', 'capital markets',
    ],
    affinity: 0.9,
    evidence: 'OptionGenie F&O order placement; Paytm gateway at HCL Healthcare',
  },
  {
    key: 'healthcare',
    terms: [
      'healthcare', 'health tech', 'healthtech', 'patient', 'clinical',
      'telemedicine', 'telehealth', 'ehr', 'emr', 'diagnostics', 'medical',
    ],
    affinity: 0.8,
    evidence: 'HCL Healthcare — patient-facing system, 5000 concurrent users',
  },
  {
    key: 'edtech-careers',
    terms: [
      'edtech', 'ed-tech', 'e-learning', 'learning platform', 'lms',
      'job platform', 'job board', 'hiring platform', 'recruitment platform',
      'career', 'university', 'student',
    ],
    affinity: 0.8,
    evidence: 'NEXIZO — student/career platform',
  },
  {
    key: 'content-marketing-web',
    terms: [
      'marketing site', 'marketing website', 'content platform', 'publishing',
      'headless cms', 'strapi', 'contentful', 'sanity', 'landing pages',
      'growth', 'seo',
    ],
    affinity: 0.7,
    evidence: 'NEXIZO — Strapi CMS, 100/100 SEO, SSG',
  },
];

// ── Narrative summary, for the AI matcher prompt ─────────────────────────────

/**
 * One-paragraph profile handed to the AI matcher so its judgement and the
 * deterministic scorer are reasoning about the same candidate. Built from the
 * facts above rather than written twice.
 */
export function resumeSummary(now: Date = new Date()): string {
  const expert = RESUME_SKILLS.filter((s) => s.proficiency === 'expert').map((s) => s.term);
  const strong = RESUME_SKILLS.filter((s) => s.proficiency === 'strong').map((s) => s.term);
  const familiar = RESUME_SKILLS.filter((s) => s.proficiency === 'familiar').map((s) => s.term);

  return [
    `Frontend-focused software engineer with ${currentYoe(now)} years of professional experience, `,
    `based in ${BASE_LOCATION.city} (${BASE_LOCATION.metro}), ${BASE_LOCATION.country}.`,
    `\nCore stack (can be interviewed deeply): ${expert.join(', ')}.`,
    `\nStrong production experience: ${strong.join(', ')}.`,
    `\nFamiliar only (not a selling point): ${familiar.join(', ')}.`,
    `\nDomains shipped in: ${RESUME_DOMAINS.map((d) => d.evidence).join('; ')}.`,
    `\nSignature strengths: web performance (LCP < 1.8s, CLS 0), technical SEO (100/100),`,
    ` reusable component architecture, Redux state management at scale, and`,
    ` operational tooling that removes manual work.`,
    `\nNot a fit: native mobile (iOS/Android/Flutter), backend-only, data/ML,`,
    ` DevOps/SRE, QA, and roles requiring 7+ years.`,
  ].join('');
}
