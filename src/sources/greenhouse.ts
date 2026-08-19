import type { Job, JobSource, GreenhouseJobsResponse, GreenhouseJob } from '../types.js';
import { logger } from '../utils/logger.js';
import { fetchJson, NOT_FOUND } from '../utils/fetchJson.js';

const BASE_URL = 'https://boards-api.greenhouse.io/v1/boards';
const FETCH_TIMEOUT_MS = 20_000;
const CONCURRENCY = 5;
const BATCH_DELAY_MS = 500;

function toJob(raw: GreenhouseJob, company: string): Job {
  return {
    id: '',
    title: raw.title,
    company,
    location: raw.location.name,
    description: raw.content ?? '',
    url: raw.absolute_url,
    source: 'greenhouse',
    postedAt: raw.updated_at ? new Date(raw.updated_at) : undefined,
  };
}

async function fetchCompany(boardToken: string): Promise<Job[]> {
  const data = await fetchJson<GreenhouseJobsResponse>(
    `${BASE_URL}/${boardToken}/jobs?content=true`,
    { timeoutMs: FETCH_TIMEOUT_MS, label: `greenhouse/${boardToken}` },
  );
  if (data === NOT_FOUND) {
    logger.debug('[greenhouse] 404 for board token "%s" — skipping', boardToken);
    return [];
  }
  return (data.jobs ?? []).map((job) => toJob(job, boardToken));
}

export class GreenhouseSource implements JobSource {
  readonly name = 'greenhouse';

  constructor(private readonly companies: string[]) {}

  async fetchJobs(): Promise<Job[]> {
    const allJobs: Job[] = [];

    for (let i = 0; i < this.companies.length; i += CONCURRENCY) {
      const batch = this.companies.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(batch.map(fetchCompany));

      for (let j = 0; j < results.length; j++) {
        const result = results[j];
        if (result === undefined) continue;
        if (result.status === 'fulfilled') {
          allJobs.push(...result.value);
        } else {
          const company = batch[j] ?? 'unknown';
          logger.warn('[greenhouse] Error fetching "%s": %s', company, result.reason);
        }
      }

      // Polite delay between batches to avoid rate limiting
      if (i + CONCURRENCY < this.companies.length) {
        await new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
      }
    }

    return allJobs;
  }
}
