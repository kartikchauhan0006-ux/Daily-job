import type { NormalizedJob, FilterResult } from '../types.js';
import { logger } from '../utils/logger.js';
import { countDistinct, matchesAny } from '../utils/text.js';
import { frontendSignalStrength } from '../ranking/jobRanker.js';
import {
  FRONTEND_STRONG,
  FRONTEND_WEAK,
  FRONTEND_GATE,
  FRONTEND_MARKER_WEAK,
  REJECT_NON_IC,
  REJECT_SENIORITY,
  REJECT_NON_ENGINEERING,
  REJECT_DOMAIN_HARD,
  REJECT_DOMAIN_SOFT,
  TARGET_MIN_YOE,
  YOE_CEILING,
} from '../config/profile.js';

/**
 * Hard filter — deliberately *minimal*.
 *
 * The old filter required a frontend keyword in the job title, which rejected
 * 99.1% of the fetched corpus and made "Software Engineer" roles that are
 * really React roles unreachable. Relevance is now decided by the scorer;
 * this stage only removes jobs that are definitively not applicable:
 *
 *   1. Not an individual-contributor role (manager, director, VP)
 *   2. Wrong seniority band — intern/junior/level-1, or staff/principal/architect
 *   3. Not an engineering role at all (recruiter, designer, PM, sales)
 *   4. A different engineering domain, AND no frontend signal to redeem it
 *   5. Years of experience unambiguously outside the target band
 *   6. No real frontend evidence anywhere in title or description
 *
 * Note what is NOT rejected here: an off-stack framework (Vue, Svelte,
 * Angular) is genuine frontend work and stays in the corpus. It is scored
 * down by `FRAMEWORK_MISMATCH` in the ranker instead, so a JD reading
 * "React, Vue or Angular" is not thrown away.
 */
export function filterJob(job: NormalizedJob): FilterResult {
  const { titleLower, searchText } = job;

  const nonIc = matchesAny(titleLower, REJECT_NON_IC);
  if (nonIc) {
    return { passed: false, reason: `non-IC role: ${nonIc.source}`, bucket: 'non-ic' };
  }

  const seniority = matchesAny(titleLower, REJECT_SENIORITY);
  if (seniority) {
    return { passed: false, reason: `seniority band: ${seniority.source}`, bucket: 'seniority' };
  }

  const nonEng = matchesAny(titleLower, REJECT_NON_ENGINEERING);
  if (nonEng) {
    return { passed: false, reason: `non-engineering: ${nonEng.source}`, bucket: 'non-engineering' };
  }

  // A title that names another engineering discipline outright is out,
  // regardless of how much React vocabulary the description contains.
  const hardDomain = matchesAny(titleLower, REJECT_DOMAIN_HARD);
  if (hardDomain) {
    return { passed: false, reason: `wrong domain: ${hardDomain.source}`, bucket: 'wrong-domain' };
  }

  // Adjacent disciplines (mobile, React Native) get a chance to redeem
  // themselves with genuine frontend content.
  const softDomain = matchesAny(titleLower, REJECT_DOMAIN_SOFT);
  if (softDomain) {
    const signal = frontendSignalStrength(searchText);
    if (signal < FRONTEND_MARKER_WEAK) {
      return {
        passed: false,
        reason: `adjacent domain (${softDomain.source}) with frontend signal ${signal.toFixed(1)}`,
        bucket: 'adjacent-domain',
      };
    }
  }

  if (!yoeCouldFit(job)) {
    const raws = job.yoe.map((r) => r.raw).join(', ');
    return {
      passed: false,
      reason: `experience requirement out of range: ${raws}`,
      bucket: 'experience',
    };
  }

  // A job must carry real frontend evidence, otherwise a pure Go backend role
  // with a generic "Software Engineer" title slips in.
  //
  // The old rule was "any 2 markers from one flat list", and that list held
  // `rest api`, `browser`, `graphql` and `web application` alongside `react`.
  // A Kafka-and-Kubernetes posting that mentioned a REST API and a browser
  // cleared it. Now one STRONG marker (react, redux, design system, ssr...)
  // is enough on its own, and weak markers alone need to pile up.
  const strong = countDistinct(searchText, FRONTEND_STRONG);
  const weak = countDistinct(searchText, FRONTEND_WEAK);
  if (strong < FRONTEND_GATE.minStrong && weak < FRONTEND_GATE.minWeak) {
    return {
      passed: false,
      reason: `no frontend signal (${strong} strong, ${weak} weak markers)`,
      bucket: 'no-frontend-signal',
    };
  }

  return { passed: true };
}

/**
 * Cheap title-only viability check.
 *
 * Exposed so sources with a two-step API (list postings, then fetch each
 * description separately) can discard obviously irrelevant titles before
 * spending a request per posting. Uses exactly the same reject patterns as
 * `filterJob`, so it can never drop something the full filter would keep.
 */
export function titleIsPlausible(title: string): boolean {
  const t = title.toLowerCase();
  return (
    !matchesAny(t, REJECT_NON_IC) &&
    !matchesAny(t, REJECT_SENIORITY) &&
    !matchesAny(t, REJECT_NON_ENGINEERING) &&
    !matchesAny(t, REJECT_DOMAIN_HARD)
  );
}

/**
 * True when ANY extracted experience requirement could plausibly fit.
 *
 * Rejects only when every requirement in the posting is clearly out of band,
 * with `YOE_REJECT_SLACK` of tolerance on the upper end. At the current
 * settings (target 3-5, slack 1) the ceiling is 6: a "6+ years" posting is a
 * stretch that still gets a look and is scored down, while "7+ years" is
 * dropped. Postings with no stated requirement always pass.
 */
export function yoeCouldFit(job: Pick<NormalizedJob, 'yoe'>): boolean {
  if (job.yoe.length === 0) return true;

  const ceiling = YOE_CEILING;
  return job.yoe.some((req) => {
    // Open-ended ("5+ years"): fits if the floor is within reach.
    if (req.max === undefined) return req.min <= ceiling;
    // Explicit range: fits if it overlaps [TARGET_MIN, ceiling].
    return req.min <= ceiling && req.max >= TARGET_MIN_YOE - 1;
  });
}

/**
 * Batch filter. Returns passing jobs plus a tally of rejection buckets so the
 * run summary can show exactly where jobs are being lost.
 */
export function filterJobs(jobs: NormalizedJob[]): {
  passed: NormalizedJob[];
  rejections: Record<string, number>;
} {
  const passed: NormalizedJob[] = [];
  const rejections: Record<string, number> = {};

  for (const job of jobs) {
    const result = filterJob(job);
    if (result.passed) {
      passed.push(job);
    } else {
      const bucket = result.bucket ?? 'other';
      rejections[bucket] = (rejections[bucket] ?? 0) + 1;
      logger.debug('[filter] SKIP %s / %s: %s', job.company, job.title, result.reason);
    }
  }

  return { passed, rejections };
}

/**
 * Drop postings older than `maxAgeHours`.
 *
 * This is now a wide safety net (default 30 days), not a relevance gate.
 * Greenhouse/Lever/Ashby return every *open* requisition and their date field
 * is a last-modified timestamp, so a 48h window discarded 65% of the corpus
 * for no benefit — the database already guarantees a job is emailed only once.
 * Recency is scored instead, in `jobRanker`.
 */
export function filterByFreshness<T extends { postedAt?: Date; company: string; title: string }>(
  jobs: T[],
  maxAgeHours: number,
): T[] {
  const cutoff = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000);
  let filtered = 0;
  const result = jobs.filter((job) => {
    if (!job.postedAt || Number.isNaN(job.postedAt.getTime())) return true;
    if (job.postedAt >= cutoff) return true;
    filtered++;
    logger.debug('[freshness] SKIP %s / %s', job.company, job.title);
    return false;
  });
  if (filtered > 0) {
    logger.info('Freshness filter removed %d jobs older than %dh', filtered, maxAgeHours);
  }
  return result;
}
