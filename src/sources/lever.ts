import type { Job, JobSource, LeverPosting } from '../types.js';
import { logger } from '../utils/logger.js';

const BASE_URL = 'https://api.lever.co/v0/postings';
const FETCH_TIMEOUT_MS = 12_000;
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
  const url = `${BASE_URL}/${site}?mode=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (res.status === 404) {
      logger.debug('[lever] 404 for site "%s" — skipping', site);
      return [];
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for site "${site}"`);
    }
    const data = (await res.json()) as LeverPosting[];
    return (Array.isArray(data) ? data : []).map((posting) => toJob(posting, site));
  } finally {
    clearTimeout(timer);
  }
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
