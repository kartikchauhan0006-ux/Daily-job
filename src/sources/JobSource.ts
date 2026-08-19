import type { Job, JobSource } from '../types.js';
import { GreenhouseSource } from './greenhouse.js';
import { LeverSource } from './lever.js';
import { AshbySource } from './ashby.js';
import { RemotiveSource } from './remotive.js';
import { HimalayasSource } from './himalayas.js';
import { RemoteOKSource } from './remoteok.js';
import { SmartRecruitersSource } from './smartrecruiters.js';
import {
  GREENHOUSE_COMPANIES,
  LEVER_COMPANIES,
  ASHBY_COMPANIES,
  SMARTRECRUITERS_COMPANIES,
} from '../config/companies.js';
import { logger } from '../utils/logger.js';

export type { JobSource };

function buildSources(): JobSource[] {
  return [
    new GreenhouseSource(GREENHOUSE_COMPANIES),
    new LeverSource(LEVER_COMPANIES),
    new AshbySource(ASHBY_COMPANIES),
    new RemotiveSource(),
    new HimalayasSource(),
    new RemoteOKSource(),
    new SmartRecruitersSource(SMARTRECRUITERS_COMPANIES),
  ];
}

/**
 * Fetch all jobs from all sources in parallel.
 *
 * Uses Promise.allSettled so that a failure in one source does not
 * prevent results from other sources from being used.
 */
export async function fetchAllJobs(): Promise<Job[]> {
  const sources = buildSources();
  logger.info('Starting job fetch from %d sources', sources.length);

  const results = await Promise.allSettled(
    sources.map((source) =>
      source
        .fetchJobs()
        .then((jobs) => {
          logger.info('[%s] Fetched %d jobs', source.name, jobs.length);
          return jobs;
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          logger.error('[%s] Failed to fetch jobs: %s', source.name, msg);
          throw err;
        }),
    ),
  );

  const allJobs: Job[] = [];
  for (const result of results) {
    if (result.status === 'fulfilled') {
      allJobs.push(...result.value);
    }
  }

  logger.info('Total jobs fetched across all sources: %d', allJobs.length);
  return allJobs;
}
