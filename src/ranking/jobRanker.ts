import type { Job, RankedJob, JobMatch } from '../types.js';

// ── Tech keyword scoring table ────────────────────────────────────────────────
interface KeywordScore {
  keyword: string;
  points: number;
}

const TECH_KEYWORDS: KeywordScore[] = [
  // Must-have for the target profile
  { keyword: 'react',            points: 15 },
  { keyword: 'typescript',       points: 12 },
  { keyword: 'next.js',          points: 10 },
  { keyword: 'nextjs',           points: 10 },
  // Strongly preferred
  { keyword: 'graphql',          points: 6 },
  { keyword: 'testing library',  points: 6 },
  { keyword: 'jest',             points: 5 },
  { keyword: 'vitest',           points: 5 },
  { keyword: 'storybook',        points: 5 },
  { keyword: 'tailwind',         points: 5 },
  { keyword: 'react query',      points: 5 },
  // Good to have
  { keyword: 'redux',            points: 4 },
  { keyword: 'zustand',          points: 4 },
  { keyword: 'accessibility',    points: 4 },
  { keyword: 'wcag',             points: 4 },
  { keyword: 'node.js',          points: 4 },
  { keyword: 'css-in-js',        points: 3 },
  { keyword: 'styled-components',points: 3 },
  { keyword: 'webpack',          points: 3 },
  { keyword: 'vite',             points: 3 },
  { keyword: 'performance',      points: 3 },
  { keyword: 'ci/cd',            points: 3 },
  { keyword: 'html',             points: 2 },
  { keyword: 'css',              points: 2 },
  // Negative signals
  { keyword: 'php',              points: -5 },
  { keyword: 'jquery',           points: -3 },
  { keyword: 'ruby on rails',    points: -3 },
];

// ── Title pattern scoring ─────────────────────────────────────────────────────
interface TitlePattern {
  pattern: RegExp;
  points: number;
  label: string;
}

const TITLE_PATTERNS: TitlePattern[] = [
  { pattern: /frontend|front.?end/i,  points: 10, label: 'frontend in title' },
  { pattern: /react\s+engineer/i,     points: 12, label: 'react engineer title' },
  { pattern: /react\s+developer/i,    points: 12, label: 'react developer title' },
  { pattern: /ui\s+engineer/i,        points: 10, label: 'ui engineer title' },
  { pattern: /senior|sr\./i,          points: 12, label: 'senior seniority' },
  { pattern: /mid.?level|midlevel/i,  points: 20, label: 'mid-level seniority (ideal)' },
  { pattern: /lead/i,                 points: 8,  label: 'lead seniority' },
];

// ── Experience sweet-spot patterns ────────────────────────────────────────────
const EXP_SWEET_SPOT_PATTERNS: RegExp[] = [
  /3\s*[-–]\s*[456]\s*(?:years?|yrs?)/i,
  /4\s*[-–]\s*[5678]\s*(?:years?|yrs?)/i,
  /5\s*[-–]\s*[678]\s*(?:years?|yrs?)/i,
  /[34]\+\s*(?:years?|yrs?)/i,
];

// ── Remote signals ────────────────────────────────────────────────────────────
const REMOTE_POSITIVE = ['remote', 'work from home', 'distributed', 'anywhere'];
const REMOTE_NEGATIVE = ['on-site only', 'onsite only', 'in-office required', 'no remote'];

// ── Location signals for India / preferred locations ─────────────────────────
const PREFERRED_LOCATIONS = [
  'india',
  'gurgaon',
  'gurugram',
  'delhi',
  'bangalore',
  'bengaluru',
  'hyderabad',
  'pune',
  'mumbai',
  'remote',
];

/**
 * Score a single job and return a JobMatch result.
 *
 * Score breakdown (max 100):
 *   Title match:      0–20 pts (capped)
 *   Tech stack:       0–50 pts (capped; can accumulate negatives before cap)
 *   Experience fit:   0–15 pts
 *   Remote/location:  0–10 pts
 *   Seniority fit:    0–5 pts
 */
export function scoreJob(job: Job): JobMatch {
  const combined = `${job.title} ${job.description}`.toLowerCase();
  const titleLower = job.title.toLowerCase();
  const locationLower = (job.location ?? '').toLowerCase();

  // ── 1. Title score ────────────────────────────────────────────────────────
  let titleScore = 0;
  const titleReasons: string[] = [];
  for (const { pattern, points, label } of TITLE_PATTERNS) {
    if (pattern.test(titleLower)) {
      titleScore += points;
      titleReasons.push(label);
    }
  }
  titleScore = Math.min(titleScore, 20);

  // ── 2. Tech stack score ───────────────────────────────────────────────────
  let techScore = 0;
  const matchedSkills: string[] = [];
  for (const { keyword, points } of TECH_KEYWORDS) {
    if (combined.includes(keyword.toLowerCase())) {
      techScore += points;
      if (points > 0) matchedSkills.push(keyword);
    }
  }
  techScore = Math.max(0, Math.min(techScore, 50));

  // ── 3. Experience fit score ───────────────────────────────────────────────
  let expScore = 0;
  for (const pattern of EXP_SWEET_SPOT_PATTERNS) {
    if (pattern.test(combined)) {
      expScore = 15;
      break;
    }
  }

  // ── 4. Remote / location score ────────────────────────────────────────────
  let locationScore = 0;
  const hasRemotePositive = REMOTE_POSITIVE.some((kw) => combined.includes(kw));
  const hasRemoteNegative = REMOTE_NEGATIVE.some((kw) => combined.includes(kw));
  if (hasRemotePositive && !hasRemoteNegative) {
    locationScore = 10;
  } else {
    // Check for preferred India locations in the location field
    const hasPreferredLocation = PREFERRED_LOCATIONS.some((loc) =>
      locationLower.includes(loc),
    );
    if (hasPreferredLocation) locationScore = 5;
  }

  // ── 5. Seniority fit score ────────────────────────────────────────────────
  let seniorityScore = 5; // default: assume mid-level if unspecified
  if (/staff|principal/i.test(titleLower)) {
    seniorityScore = 1;
  } else if (/senior|sr\./i.test(titleLower)) {
    seniorityScore = 3;
  } else if (/lead/i.test(titleLower)) {
    seniorityScore = 2;
  } else if (/junior|jr\.|entry.?level|associate/i.test(titleLower)) {
    seniorityScore = 0;
  }

  const rawTotal = titleScore + techScore + expScore + locationScore + seniorityScore;
  const score = Math.min(100, Math.max(0, rawTotal));

  // ── Compile reasons ────────────────────────────────────────────────────────
  const reasons: string[] = [
    ...titleReasons,
    ...(matchedSkills.length > 0
      ? [`Matched skills: ${matchedSkills.join(', ')}`]
      : []),
    ...(expScore > 0 ? ['Experience range matches 3–6 YOE'] : []),
    ...(locationScore === 10 ? ['Remote-friendly role'] : []),
    ...(locationScore === 5 ? ['Preferred location'] : []),
  ];

  return { score, matchedSkills, reasons };
}

/**
 * Score all jobs and return as RankedJob[], sorted by matchScore descending.
 */
export function scoreJobs(jobs: Job[]): RankedJob[] {
  return jobs
    .map((job) => {
      const match = scoreJob(job);
      return {
        ...job,
        matchScore: match.score,
        matchedSkills: match.matchedSkills,
        reasons: match.reasons,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}
