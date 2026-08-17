import type { Job, JobSource, HimalayasResponse, HimalayasJob } from '../types.js';
import { logger } from '../utils/logger.js';

const QUERIES = ['react frontend', 'typescript frontend', 'next.js engineer'];
const LIMIT = 20;

function toJob(raw: HimalayasJob): Job {
  return {
    id: '',
    title: raw.title,
    company: raw.company.name,
    location: raw.location ?? 'Remote',
    description: raw.descriptionHtml ?? raw.description ?? '',
    url: raw.applyUrl ?? raw.url,
    source: 'himalayas',
    postedAt: raw.postedAt ? new Date(raw.postedAt) : undefined,
    employmentType: raw.employmentType,
  };
}

export class HimalayasSource implements JobSource {
  readonly name = 'himalayas';

  async fetchJobs(): Promise<Job[]> {
    const results = await Promise.allSettled(QUERIES.map((q) => this.fetchQuery(q)));
    const allJobs: Job[] = [];
    for (const r of results) {
      if (r.status === 'fulfilled') {
        allJobs.push(...r.value);
      } else {
        const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
        logger.warn('[himalayas] Query failed: %s', msg);
      }
    }
    return allJobs;
  }

  private async fetchQuery(q: string): Promise<Job[]> {
    const url = `https://himalayas.app/jobs/api?q=${encodeURIComponent(q)}&limit=${LIMIT}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`Himalayas HTTP ${res.status}`);
    const data = (await res.json()) as HimalayasResponse;
    return (data.jobs ?? []).map(toJob);
  }
}
