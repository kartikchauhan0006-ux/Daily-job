/**
 * Daily Job Alert Bot — Main Orchestrator
 *
 * Pipeline:
 *   Sources → Fetch → Normalize → Filter → Relevance Score → Rank
 *           → Deduplicate → Select → Email → Mark sent
 *
 * Note the ordering change: scoring now happens BEFORE deduplication, so when
 * the same role is found on two boards the better-scoring record (usually the
 * one with the India-eligible location) is the one that survives. Previously
 * dedup ran first and kept whichever copy happened to be seen first.
 */

import { fetchAllJobs } from './sources/JobSource.js';
import { filterJobs, filterByFreshness } from './filters/jobFilter.js';
import { normalizeJobs } from './normalize/normalizeJob.js';
import { openDb, upsertJob, markSent, pruneOldJobs, jobCounts } from './database/database.js';
import { deduplicateJobs } from './utils/deduplicate.js';
import { createMatcher } from './matching/JobMatcher.js';
import { selectJobs } from './ranking/select.js';
import { sendDigestEmail } from './email/emailService.js';
import { logger } from './utils/logger.js';
import type { RankedJob, RunStats } from './types.js';

const MIN_SCORE = parseInt(process.env['MIN_SCORE_TO_SEND'] ?? '50', 10);
const MAX_JOBS = parseInt(process.env['MAX_JOBS_PER_EMAIL'] ?? '25', 10);
const MAX_PER_COMPANY = parseInt(process.env['MAX_JOBS_PER_COMPANY'] ?? '3', 10);
/** Digest slots held for roles an India-based candidate can actually apply to. */
const RESERVE_ELIGIBLE = parseInt(process.env['RESERVE_INDIA_SLOTS'] ?? '8', 10);
const DRY_RUN = process.env['DRY_RUN'] === 'true';
/**
 * Wide by default. This is a safety net against ancient postings, not a
 * relevance gate — the database guarantees a job is emailed only once, so
 * a narrow window only throws away jobs you have never seen.
 */
const MAX_JOB_AGE_HOURS = parseInt(process.env['MAX_JOB_AGE_HOURS'] ?? '720', 10);

async function main(): Promise<void> {
  const startTime = Date.now();
  logger.info('Starting Daily Job Alert Bot%s', DRY_RUN ? ' (DRY RUN)' : '');

  const stats: RunStats = {
    totalFetched: 0,
    afterFreshness: 0,
    afterFilter: 0,
    afterDedup: 0,
    afterScore: 0,
    qualified: 0,
    sent: 0,
    bySource: {},
    rejections: {},
    errors: [],
  };

  const db = openDb();

  try {
    pruneOldJobs(db);

    // ── 1. Fetch ─────────────────────────────────────────────────────────────
    const rawJobs = await fetchAllJobs();
    stats.totalFetched = rawJobs.length;
    for (const job of rawJobs) {
      stats.bySource[job.source] = (stats.bySource[job.source] ?? 0) + 1;
    }
    logger.info('%d total jobs fetched', rawJobs.length);

    // ── 2. Freshness safety net ──────────────────────────────────────────────
    const freshJobs = filterByFreshness(rawJobs, MAX_JOB_AGE_HOURS);
    stats.afterFreshness = freshJobs.length;

    // ── 3. Normalize — strip HTML, extract YOE / seniority / location class ──
    const normalized = normalizeJobs(freshJobs);
    logger.info('%d jobs normalized', normalized.length);

    // ── 4. Hard filter — remove only what is definitively inapplicable ───────
    const { passed: filteredJobs, rejections } = filterJobs(normalized);
    stats.afterFilter = filteredJobs.length;
    stats.rejections = rejections;
    logger.info('%d jobs passed the hard filter', filteredJobs.length);
    for (const [bucket, n] of Object.entries(rejections).sort((a, b) => b[1] - a[1])) {
      logger.info('  rejected %-22s %d', bucket, n);
    }

    // ── 5. Relevance score ───────────────────────────────────────────────────
    const matcher = createMatcher();
    const scored: RankedJob[] = [];
    for (const job of filteredJobs) {
      const match = await matcher.match(job);
      scored.push({
        ...job,
        matchScore: match.score,
        matchedSkills: match.matchedSkills,
        reasons: match.reasons,
        ...(match.breakdown ? { breakdown: match.breakdown } : {}),
      });
    }
    stats.afterScore = scored.length;

    // ── 6. Rank ──────────────────────────────────────────────────────────────
    scored.sort((a, b) => b.matchScore - a.matchScore);

    // ── 7. Deduplicate — keeps the best record, drops already-emailed jobs ───
    const candidates = deduplicateJobs(scored, db);
    stats.afterDedup = candidates.length;
    logger.info('%d unique jobs not previously emailed', candidates.length);

    // ── 8. Persist every candidate (unsent rows stay eligible) ───────────────
    const persist = db.transaction((jobs: RankedJob[]) => {
      for (const job of jobs) upsertJob(db, job);
    });
    persist(candidates);

    // ── 9. Select for the digest ─────────────────────────────────────────────
    const { selected, qualified } = selectJobs(candidates, {
      minScore: MIN_SCORE,
      maxJobs: MAX_JOBS,
      maxPerCompany: MAX_PER_COMPANY,
      reserveForEligible: RESERVE_ELIGIBLE,
    });
    stats.qualified = qualified;
    stats.sent = selected.length;
    logger.info(
      '%d jobs scored >= %d; sending %d (cap %d, max %d per company)',
      qualified,
      MIN_SCORE,
      selected.length,
      MAX_JOBS,
      MAX_PER_COMPANY,
    );

    if (DRY_RUN) {
      logger.info('=== DRY RUN — selected jobs ===');
      for (const job of selected) {
        const b = job.breakdown;
        console.log(
          `  [${String(job.matchScore).padStart(3)}] ${job.company} / ${job.title}\n` +
            `        ${job.location}  ·  ${job.source}  ·  ${job.locationClass}  ·  ${job.seniority}\n` +
            (b
              ? `        role=${b.role.toFixed(0)} skills=${b.skills.toFixed(0)} sen=${b.seniority.toFixed(0)} loc=${b.location.toFixed(0)} dom=${b.domain.toFixed(0)} rec=${b.recency.toFixed(0)} pen=${b.penalty.toFixed(0)}\n`
              : '') +
            `        ${job.url}`,
        );
      }
      const counts = jobCounts(db);
      logger.info('DB holds %d jobs (%d already emailed)', counts.total, counts.sent);
      logger.info('DRY RUN complete — no email sent, nothing marked as sent');
      return;
    }

    // ── 10. Email ────────────────────────────────────────────────────────────
    await sendDigestEmail(selected, stats);

    // ── 11. Mark sent — only after a confirmed delivery ──────────────────────
    markSent(
      db,
      selected.map((j) => j.id),
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    stats.errors.push(msg);
    logger.error('Fatal error: %s', msg);
    db.close();
    process.exit(1);
  } finally {
    if (db.open) db.close();
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  logger.info(
    'Done in %ss — fetched %d, filtered %d, unique %d, qualified %d, sent %d',
    elapsed,
    stats.totalFetched,
    stats.afterFilter,
    stats.afterDedup,
    stats.qualified,
    stats.sent,
  );
}

main().catch((err: unknown) => {
  console.error('[ERROR] Unhandled error in main:', err);
  process.exit(1);
});
