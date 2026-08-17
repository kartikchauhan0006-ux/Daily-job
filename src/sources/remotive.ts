import type { Job, JobSource, RemotiveResponse, RemotiveJob } from '../types.js';

const REMOTIVE_URL =
  'https://remotive.com/api/remote-jobs?category=software-dev&limit=100';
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
