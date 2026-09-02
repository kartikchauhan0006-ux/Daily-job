import type { RankedJob, LocationClass } from '../types.js';

/**
 * Location classes an India-based candidate can actually apply to.
 *
 * Kept deliberately wide: `india-other` requires relocation and is scored
 * lower than NCR, but it is still applicable, so it competes for the reserved
 * slots rather than being treated like a US-only posting.
 */
const ELIGIBLE_CLASSES: ReadonlySet<LocationClass> = new Set<LocationClass>([
  'india-preferred',
  'india-other',
  'remote-open',
]);

export interface SelectOptions {
  minScore: number;
  maxJobs: number;
  /**
   * Cap per company so one large board (Stripe and Coinbase each post dozens of
   * frontend roles) cannot consume the whole digest.
   */
  maxPerCompany: number;
  /**
   * Slots held for India-based or India-open-remote roles.
   *
   * Without this, US-based postings win on raw score — they are numerous and
   * well written — and crowd out the handful of roles that are actually
   * applicable. The reserve is a floor, not a quota: if fewer eligible jobs
   * exist the remaining slots go to the general pool.
   */
  reserveForEligible?: number;
}

export interface SelectResult {
  selected: RankedJob[];
  /** How many cleared minScore before the caps were applied. */
  qualified: number;
}

/**
 * Choose the jobs that go into the digest.
 *
 * Previously this was a bare `filter(score >= MIN).slice(0, MAX)`, which let a
 * single company monopolise the email and silently discarded the overflow. The
 * overflow is now genuinely deferred rather than lost: unsent jobs are not
 * suppressed by the deduplicator, so anything crowded out today is eligible
 * again tomorrow.
 */
export function selectJobs(jobs: RankedJob[], opts: SelectOptions): SelectResult {
  const qualifying = jobs
    .filter((j) => j.matchScore >= opts.minScore)
    .sort((a, b) => b.matchScore - a.matchScore);

  const perCompany = new Map<string, number>();
  const selected: RankedJob[] = [];
  const taken = new Set<RankedJob>();

  const tryTake = (job: RankedJob): boolean => {
    if (selected.length >= opts.maxJobs) return false;
    if (taken.has(job)) return false;
    const key = job.company.toLowerCase().trim();
    const used = perCompany.get(key) ?? 0;
    if (used >= opts.maxPerCompany) return false;
    perCompany.set(key, used + 1);
    selected.push(job);
    taken.add(job);
    return true;
  };

  // Pass 1 — fill the reserved slots with India-applicable roles.
  const reserve = Math.min(opts.reserveForEligible ?? 0, opts.maxJobs);
  if (reserve > 0) {
    for (const job of qualifying) {
      if (selected.length >= reserve) break;
      if (ELIGIBLE_CLASSES.has(job.locationClass)) tryTake(job);
    }
  }

  // Pass 2 — best remaining jobs regardless of location.
  for (const job of qualifying) {
    if (selected.length >= opts.maxJobs) break;
    tryTake(job);
  }

  selected.sort((a, b) => b.matchScore - a.matchScore);
  return { selected, qualified: qualifying.length };
}
