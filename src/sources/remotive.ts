import type { Job, JobSource, RemotiveResponse, RemotiveJob } from '../types.js';

/**
 * Remotive's API is heavily degraded: it returns the same ~17 postings
 * regardless of `category`, `search` or `limit`. The params are kept off so the
 * response is not mistaken for a filtered query. Retained as a cheap extra
 * source, but it is no longer expected to contribute meaningful volume.
 */
const REMOTIVE_URL = 'https://remotive.com/api/remote-jobs?category=software-dev';
const FETCH_TIMEOUT_MS = 15_000;

function toJob(raw: RemotiveJob): Job {
  return {
    id: '',
    title: raw.title,
    company: raw.company_name,
    location: raw.candidate_required_location || 'Remote',
    description: raw.description ?? '',
    url: raw.url,
    source: 'remotive',
    postedAt: raw.publication_date ? new Date(raw.publication_date) : undefined,
    employmentType: raw.job_type,
    tags: raw.tags,
  };
}

export class RemotiveSource implements JobSource {
  readonly name = 'remotive';

  async fetchJobs(): Promise<Job[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const res = await fetch(REMOTIVE_URL, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Remotive HTTP ${res.status}`);
      }
      const data = (await res.json()) as RemotiveResponse;
      return (data.jobs ?? []).map(toJob);
    } finally {
      clearTimeout(timer);
    }
  }
}
