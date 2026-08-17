import type { Job, JobMatcher, JobMatch } from '../types.js';
import { scoreJob } from '../ranking/jobRanker.js';

/**
 * Deterministic matcher backed by the points-based scoring system.
 * Always available — no external API keys required.
 */
export class DeterministicMatcher implements JobMatcher {
  async match(job: Job): Promise<JobMatch> {
    return scoreJob(job);
  }
}
