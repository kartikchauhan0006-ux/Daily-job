import type { Job, JobSource, LeverPosting } from '../types.js';
import { logger } from '../utils/logger.js';
import { fetchJson, NOT_FOUND } from '../utils/fetchJson.js';

const BASE_URL = 'https://api.lever.co/v0/postings';
const FETCH_TIMEOUT_MS = 20_000;
const CONCURRENCY = 5;
const BATCH_DELAY_MS = 500;

function toJob(raw: LeverPosting, company: string): Job {
  return {
    id: '',
    title: raw.text,
    company,
    location: raw.categories?.location ?? 'Unknown',
    description: raw.descriptionPlain ?? raw.description ?? '',
    url: raw.hostedUrl,
    source: 'lever',
    postedAt: raw.createdAt ? new Date(raw.createdAt) : undefined,
    employmentType: raw.categories?.commitment,
  };
}

async function fetchCompany(site: string): Promise<Job[]> {
  const data = await fetchJson<LeverPosting[]>(`${BASE_URL}/${site}?mode=json`, {
    timeoutMs: FETCH_TIMEOUT_MS,
    label: `lever/${site}`,
  });
  if (data === NOT_FOUND) {
    logger.debug('[lever] 404 for site "%s" — skipping', site);
    return [];
  }
  return (Array.isArray(data) ? data : []).map((posting) => toJob(posting, site));
}

export class LeverSource implements JobSource {
  readonly name = 'lever';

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
          logger.warn('[lever] Error fetching "%s": %s', company, result.reason);
        }
      }

      if (i + CONCURRENCY < this.companies.length) {
        await new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
      }
    }

    return allJobs;
  }
}
