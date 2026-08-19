import crypto from 'node:crypto';
import type { NormalizedJob, RankedJob } from '../types.js';
import { sentJobIds } from '../database/database.js';
import type Database from 'better-sqlite3';
import { logger } from '../utils/logger.js';

/**
 * Generate a stable, SOURCE-INDEPENDENT identity for a job posting.
 *
 * The previous implementation hashed (source + company + title + url), which
 * meant the same posting picked up from two sources — or re-listed at a new
 * URL — produced two different IDs. Measured on a live corpus: 3,514 postings
 * produced 3,514 distinct IDs, collapsing nothing, while company+title alone
 * would have collapsed 516.
 *
 * Identity is now (company + normalized title) only, so the same role never
 * appears twice in one digest regardless of which board it came from.
 */
export function generateJobId(company: string, title: string): string {
  const input = `${normalizeCompany(company)}::${normalizeTitle(title)}`;
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex').slice(0, 40);
}

export function normalizeCompany(company: string): string {
  return company
    .toLowerCase()
    .trim()
    // Strip legal suffixes so "Razorpay Software Private Limited" == "razorpay"
    .replace(/\b(private|pvt\.?|limited|ltd\.?|inc\.?|llc|corp\.?|corporation|gmbh|technologies|technology|labs|software)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    // Job codes: (Req #12345), [JR-1234], (2024-123)
    .replace(/[[(#]+\s*(req\s*#?\s*\d+|jr[-\s]*\d+|\d{4,}[-\d]*)\s*[\])]?/gi, ' ')
    // Employment/location markers that vary between boards
    .replace(/\(?\b(remote|hybrid|on[\s-]?site|contract|full[\s-]?time|part[\s-]?time|permanent)\b\)?/gi, ' ')
    // Trailing region qualifiers: "— India", "(US)", ", EMEA"
    .replace(/[-–—,|(]\s*(india|us|usa|emea|apac|uk|eu|global|worldwide)\s*\)?\s*$/gi, ' ')
    .replace(/[^a-z0-9+#.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Collapse duplicates within the batch, then drop anything already emailed.
 *
 * When two records share an identity the better one is kept, judged by
 * match score first (it already encodes location eligibility) and description
 * richness second — so "Frontend Engineer, Bangalore" wins over the same
 * role's "Remote - US" listing, and a full JD wins over a stub.
 */
export function deduplicateJobs(jobs: RankedJob[], db: Database.Database): RankedJob[] {
  const best = new Map<string, RankedJob>();
  let collapsed = 0;

  for (const job of jobs) {
    job.id = generateJobId(job.company, job.title);
    const incumbent = best.get(job.id);
    if (incumbent === undefined) {
      best.set(job.id, job);
      continue;
    }
    collapsed++;
    if (isBetterRecord(job, incumbent)) best.set(job.id, job);
  }

  if (collapsed > 0) logger.info('Collapsed %d duplicate postings', collapsed);

  // Only jobs that were actually EMAILED are excluded. The old code excluded
  // anything ever *seen*, so a job that scored below the threshold or fell
  // outside the per-email cap was buried permanently, even though it had never
  // been sent. Those now come back for reconsideration on later runs.
  const alreadySent = sentJobIds(db);
  const fresh: RankedJob[] = [];
  let suppressed = 0;
  for (const job of best.values()) {
    if (alreadySent.has(job.id)) {
      suppressed++;
      continue;
    }
    fresh.push(job);
  }

  if (suppressed > 0) logger.info('Suppressed %d jobs already emailed previously', suppressed);
  return fresh;
}

function isBetterRecord(candidate: RankedJob, incumbent: RankedJob): boolean {
  if (candidate.matchScore !== incumbent.matchScore) {
    return candidate.matchScore > incumbent.matchScore;
  }
  return (candidate.text?.length ?? 0) > (incumbent.text?.length ?? 0);
}

/** Collapse duplicates without touching the database (used pre-scoring/tests). */
export function collapseDuplicates(jobs: NormalizedJob[]): NormalizedJob[] {
  const seen = new Map<string, NormalizedJob>();
  for (const job of jobs) {
    const id = generateJobId(job.company, job.title);
    job.id = id;
    const incumbent = seen.get(id);
    if (!incumbent || (job.text?.length ?? 0) > (incumbent.text?.length ?? 0)) {
      seen.set(id, job);
    }
  }
  return [...seen.values()];
}
