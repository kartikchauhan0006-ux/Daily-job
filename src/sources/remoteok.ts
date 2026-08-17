import type { Job, JobSource, RemoteOKEntry } from '../types.js';

function toJob(raw: RemoteOKEntry): Job {
  let postedAt: Date | undefined;
  if (raw.date) {
    postedAt = new Date(raw.date);
  } else if (raw.epoch) {
    postedAt = new Date(raw.epoch * 1000);
  }

  return {
    id: '',
    title: raw.position ?? '',
    company: raw.company ?? '',
    location: raw.location ?? 'Remote',
    description: raw.description ?? '',
    url: raw.apply_url ?? raw.url ?? '',
    source: 'remoteok',
    postedAt,
  };
}

export class RemoteOKSource implements JobSource {
  readonly name = 'remoteok';
  private readonly URL = 'https://remoteok.com/api?tags=react,typescript&limit=100';

  async fetchJobs(): Promise<Job[]> {
    const res = await fetch(this.URL, {
      signal: AbortSignal.timeout(15_000),
      headers: { 'User-Agent': 'JobAlertBot/1.0' },
    });
    if (!res.ok) throw new Error(`RemoteOK HTTP ${res.status}`);
    const data = (await res.json()) as RemoteOKEntry[];
    return data
      .filter((entry) => !entry.legal && entry.position !== undefined)
      .map(toJob);
  }
}
