import type { Job, FilterResult } from '../types.js';
import { logger } from '../utils/logger.js';

// ── Title include keywords ────────────────────────────────────────────────────
// At least one of these must appear in the job title (case-insensitive)
const TITLE_INCLUDE: string[] = [
  'frontend',
  'front-end',
  'front end',
  'react',
  'ui engineer',
  'ui developer',
  'web engineer',
  'javascript engineer',
  'typescript engineer',
  'next.js',
  'nextjs',
];

// ── Title exclude keywords ────────────────────────────────────────────────────
// If any of these appear in the title the job is rejected
const TITLE_EXCLUDE: string[] = [
  'backend',
  'back-end',
  'devops',
  'data engineer',
  'data scientist',
  'machine learning',
  'ios',
  'android',
  'flutter',
  'flutter developer',
  'mobile developer',
  'embedded',
  'firmware',
  'qa engineer',
  'test engineer',
  'quality engineer',
  'security engineer',
  'site reliability',
  ' sre',
  'principal',
  'staff ',
  'director',
  ' vp',
  'vice president',
  'head of',
  'engineering manager',
  'intern',
  'junior',
  ' jr.',
  'associate engineer',
];

// ── Description-level exclusions ─────────────────────────────────────────────
// Only the most explicit signals checked in description to avoid false positives
const DESC_EXCLUDE_PHRASES: string[] = [
  'ios developer',
  'android developer',
  'flutter developer',
  'backend engineer',
  'backend developer',
];

// ── Experience year range ─────────────────────────────────────────────────────
const TARGET_MIN_YOE = 3;
const TARGET_MAX_YOE = 6;

/**
 * Hard filter for a single job.
 *
 * Returns { passed: true } or { passed: false, reason: string }.
 * All checks are case-insensitive.
 */
export function filterJob(job: Job): FilterResult {
  const titleLower = job.title.toLowerCase();
  const descLower = job.description.toLowerCase();

  // 1. Title must contain at least one frontend keyword
  const hasFrontendKeyword = TITLE_INCLUDE.some((kw) => titleLower.includes(kw));
  if (!hasFrontendKeyword) {
    return {
      passed: false,
      reason: `No frontend keyword in title: "${job.title}"`,
    };
  }

  // 2. Title must not contain any exclusion keyword
  const excludedTitleKw = TITLE_EXCLUDE.find((kw) => titleLower.includes(kw));
  if (excludedTitleKw) {
    return {
      passed: false,
      reason: `Excluded keyword "${excludedTitleKw.trim()}" in title: "${job.title}"`,
    };
  }

  // 3. Description must not contain explicit non-frontend role phrases
  const excludedDescPhrase = DESC_EXCLUDE_PHRASES.find((phrase) =>
    descLower.includes(phrase),
  );
  if (excludedDescPhrase) {
    return {
      passed: false,
      reason: `Excluded phrase "${excludedDescPhrase}" in description`,
    };
  }

  // 4. Experience range check — only filter if explicitly outside [3, 6] YOE
  const expCheck = checkExperienceRange(job.description);
  if (expCheck === false) {
    return {
      passed: false,
      reason: `Experience requirement outside ${TARGET_MIN_YOE}–${TARGET_MAX_YOE} YOE range`,
    };
  }

  return { passed: true };
}

/**
 * Check whether the experience requirement overlaps with [TARGET_MIN_YOE, TARGET_MAX_YOE].
 *
 * Returns:
 *   null  — no experience requirement detected → do not filter
 *   true  — requirement overlaps with [3, 6] → keep
 *   false — requirement does not overlap (e.g. "8+ years") → reject
 */
function checkExperienceRange(description: string): boolean | null {
  // Pattern: "4-7 years" / "4–7 years"
  const rangePattern = /(\d+)\s*[-–]\s*(\d+)\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)?/gi;
  // Pattern: "5+ years"
  const minPattern = /(\d+)\+\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)?/gi;

  let found = false;
  let match: RegExpExecArray | null;

  // Check explicit ranges first
  while ((match = rangePattern.exec(description)) !== null) {
    found = true;
    const lo = parseInt(match[1] ?? '0', 10);
    const hi = parseInt(match[2] ?? '0', 10);
    // Overlap if: lo <= TARGET_MAX and hi >= TARGET_MIN
    if (lo <= TARGET_MAX_YOE && hi >= TARGET_MIN_YOE) return true;
    return false;
  }

  // Check "N+ years" minimums
  while ((match = minPattern.exec(description)) !== null) {
    found = true;
    const min = parseInt(match[1] ?? '0', 10);
    // "7+ years" means minimum 7 — too senior for our target
    if (min <= TARGET_MAX_YOE) return true;
    return false;
  }

  return found ? false : null;
}

/**
 * Batch filter: returns only passing jobs.
 * Rejection reasons are logged at DEBUG level.
 */
export function filterJobs(jobs: Job[]): Job[] {
  const passing: Job[] = [];
  for (const job of jobs) {
    const result = filterJob(job);
    if (result.passed) {
      passing.push(job);
    } else {
      logger.debug('[filter] SKIP %s / %s: %s', job.company, job.title, result.reason);
    }
  }
  return passing;
}

/**
 * Filter out jobs older than maxAgeHours when a posting date is available.
 * Jobs with no postedAt date are kept (benefit of the doubt).
 */
export function filterByFreshness(jobs: Job[], maxAgeHours: number): Job[] {
  const cutoff = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000);
  let filtered = 0;
  const result = jobs.filter((job) => {
    if (!job.postedAt) return true;
    if (job.postedAt >= cutoff) return true;
    filtered++;
    logger.debug('[freshness] SKIP %s / %s: posted %s', job.company, job.title, job.postedAt.toISOString());
    return false;
  });
  if (filtered > 0) logger.info('Freshness filter removed %d jobs older than %dh', filtered, maxAgeHours);
  return result;
}
