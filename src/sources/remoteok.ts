import type { Job, JobSource, RemoteOKEntry } from '../types.js';

/**
 * RemoteOK public feed.
 *
 * The previous URL was `?tags=react,typescript&limit=100`. Neither parameter
 * is honoured by this endpoint — the response was the generic latest-jobs feed
 * (cleaners, accounts-receivable clerks) while appearing to be a filtered
 * React query. The params are dropped and relevance is left to the scorer,
 * which is the only thing that can actually judge it.
 */
function toJob(raw: RemoteOKEntry): Job {
  let postedAt: Date | undefined;
  if (raw.date) postedAt = new Date(raw.date);
  else if (raw.epoch) postedAt = new Date(raw.epoch * 1000);

  return {
    id: '',
    title: raw.position ?? '',
    company: raw.company ?? '',
    location: raw.location?.trim() || 'Remote',
    description: raw.description ?? '',
    url: raw.apply_url ?? raw.url ?? '',
    source: 'remoteok',
    postedAt,
    tags: raw.tags,
  };
}

export class RemoteOKSource implements JobSource {
  readonly name = 'remoteok';
  private readonly URL = 'https://remoteok.com/api';

  async fetchJobs(): Promise<Job[]> {
    const res = await fetch(this.URL, {
      signal: AbortSignal.timeout(15_000),
      headers: { 'User-Agent': 'JobAlertBot/1.0' },
    });
    if (!res.ok) throw new Error(`RemoteOK HTTP ${res.status}`);
    const data = (await res.json()) as RemoteOKEntry[];
    return data
      // The first element is a legal/metadata notice, not a posting.
      .filter((entry) => !entry.legal && entry.position !== undefined)
      .map(toJob);
  }
}
