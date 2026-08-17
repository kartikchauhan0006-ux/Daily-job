/**
 * Daily Job Alert Bot — Main Orchestrator
 *
 * Flow:
 *   Load config → Open DB → Fetch jobs → Filter → Deduplicate →
 *   Match/Score → Persist → Send email → Mark sent → Close DB
 */

import { fetchAllJobs } from './sources/JobSource.js';
import { filterJobs, filterByFreshness } from './filters/jobFilter.js';
import { openDb, upsertJob, markSent, pruneOldJobs } from './database/database.js';
import { deduplicateJobs } from './utils/deduplicate.js';
import { createMatcher } from './matching/JobMatcher.js';
import { sendDigestEmail } from './email/emailService.js';
import { logger } from './utils/logger.js';
import type { RankedJob, RunStats } from './types.js';

const MIN_SCORE = parseInt(process.env['MIN_SCORE_TO_SEND'] ?? '30', 10);
const MAX_JOBS = parseInt(process.env['MAX_JOBS_PER_EMAIL'] ?? '20', 10);
const DRY_RUN = process.env['DRY_RUN'] === 'true';
const MAX_JOB_AGE_HOURS = parseInt(process.env['MAX_JOB_AGE_HOURS'] ?? '48', 10);

async function main(): Promise<void> {
  const startTime = Date.now();
  logger.info('Starting Daily Job Alert Bot%s', DRY_RUN ? ' (DRY RUN)' : '');

  const stats: RunStats = {
    totalFetched: 0,
    afterFreshness: 0,
    afterFilter: 0,
    afterDedup: 0,
    afterScore: 0,
    sent: 0,
    errors: [],
  };

  // ── 1. Open database ───────────────────────────────────────────────────────
  const db = openDb();

  try {
    // ── 2. Prune old sent jobs to keep DB lean ─────────────────────────────
    pruneOldJobs(db);

    // ── 3. Fetch from all sources ──────────────────────────────────────────
    const rawJobs = await fetchAllJobs();
    stats.totalFetched = rawJobs.length;
    logger.info('%d total jobs fetched', rawJobs.length);

    // ── 4. Freshness filter: drop jobs older than MAX_JOB_AGE_HOURS ────────
    const freshJobs = filterByFreshness(rawJobs, MAX_JOB_AGE_HOURS);
    stats.afterFreshness = freshJobs.length;
    logger.info('%d jobs within freshness window (%dh)', freshJobs.length, MAX_JOB_AGE_HOURS);

    // ── 5. Hard filter: frontend/React roles in 3–6 YOE range ─────────────
    const filteredJobs = filterJobs(freshJobs);
    stats.afterFilter = filteredJobs.length;
    logger.info('%d jobs passed the frontend filter', filteredJobs.length);

    // ── 6. Deduplicate: assign stable IDs, drop already-seen ──────────────
    const newJobs = deduplicateJobs(filteredJobs, db);
    stats.afterDedup = newJobs.length;
    logger.info('%d new jobs not seen before', newJobs.length);

    // ── 7. Score all new jobs ──────────────────────────────────────────────
    const matcher = createMatcher();
    const rankedJobs: RankedJob[] = [];

    for (const job of newJobs) {
      const match = await matcher.match(job);
      rankedJobs.push({
        ...job,
        matchScore: match.score,
        matchedSkills: match.matchedSkills,
        reasons: match.reasons,
      });
    }

    // Sort by score descending
    rankedJobs.sort((a, b) => b.matchScore - a.matchScore);
    stats.afterScore = rankedJobs.length;
    logger.info('%d jobs scored', rankedJobs.length);

    // ── 8. Persist all new jobs to DB ──────────────────────────────────────
    for (const job of rankedJobs) {
      upsertJob(db, job);
    }

    // ── 9. Select jobs for email ───────────────────────────────────────────
    const jobsToSend = rankedJobs.filter((j) => j.matchScore >= MIN_SCORE).slice(0, MAX_JOBS);
    stats.sent = jobsToSend.length;
    logger.info(
      '%d jobs qualify for email (score >= %d, cap %d)',
      jobsToSend.length,
      MIN_SCORE,
      MAX_JOBS,
    );

    if (DRY_RUN) {
      // Print results and exit without sending
      logger.info('=== DRY RUN — top matching jobs ===');
      for (const job of jobsToSend) {
        console.log(
          `  [${job.matchScore}] ${job.company} / ${job.title} — ${job.location}\n    ${job.url}`,
        );
        console.log(`    Skills: ${job.matchedSkills.join(', ')}`);
        console.log(`    Reasons: ${job.reasons.join('; ')}`);
      }
      logger.info('DRY RUN complete — no email sent, no jobs marked as sent');
      return;
    }

    // ── 10. Send email ─────────────────────────────────────────────────────
    await sendDigestEmail(jobsToSend, stats);

    // ── 11. Mark jobs as sent (only if email succeeded) ────────────────────
    markSent(
      db,
      jobsToSend.map((j) => j.id),
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    stats.errors.push(msg);
    logger.error('Fatal error: %s', msg);
    process.exit(1);
  } finally {
    db.close();
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  logger.info(
    'Done in %ss — fetched %d, filtered %d, new %d, sent %d',
    elapsed,
    stats.totalFetched,
    stats.afterFilter,
    stats.afterDedup,
    stats.sent,
  );
}

main().catch((err: unknown) => {
  console.error('[ERROR] Unhandled error in main:', err);
  process.exit(1);
});
