import type { Job, JobSource, AshbyJobBoardResponse, AshbyJob } from '../types.js';
import { logger } from '../utils/logger.js';

const BASE_URL = 'https://api.ashbyhq.com/posting-api/job-board';
const FETCH_TIMEOUT_MS = 12_000;
const CONCURRENCY = 5;
const BATCH_DELAY_MS = 500;

function toJob(raw: AshbyJob, company: string): Job {
  return {
    id: '',
    title: raw.title,
    company,
    location: raw.locationName ?? 'Unknown',
    description: raw.descriptionHtml ?? '',
    url: raw.jobUrl,
    source: 'ashby',
    postedAt: raw.publishedAt ? new Date(raw.publishedAt) : undefined,
  };
}

async function fetchCompany(org: string): Promise<Job[]> {
  const url = `${BASE_URL}/${org}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (res.status === 404) {
      logger.debug('[ashby] 404 for org "%s" — skipping', org);
      return [];
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for org "${org}"`);
    }
    const data = (await res.json()) as AshbyJobBoardResponse;
    return (data.jobs ?? []).map((job) => toJob(job, org));
  } finally {
    clearTimeout(timer);
  }
}

export class AshbySource implements JobSource {
  readonly name = 'ashby';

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
          logger.warn('[ashby] Error fetching "%s": %s', company, result.reason);
        }
      }

      if (i + CONCURRENCY < this.companies.length) {
        await new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
      }
    }

    return allJobs;
  }
}
