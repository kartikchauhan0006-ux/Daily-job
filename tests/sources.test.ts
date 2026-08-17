import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RemotiveSource } from '../src/sources/remotive.js';
import { GreenhouseSource } from '../src/sources/greenhouse.js';
import { HimalayasSource } from '../src/sources/himalayas.js';
import { RemoteOKSource } from '../src/sources/remoteok.js';
import { fetchAllJobs } from '../src/sources/JobSource.js';

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── RemotiveSource ────────────────────────────────────────────────────────────

describe('RemotiveSource', () => {
  it('maps response to Job[] on success', async () => {
    const mockResponse = {
      jobs: [
        {
          id: 1,
          url: 'https://remotive.com/job/1',
          title: 'React Developer',
          company_name: 'Acme Corp',
          category: 'software-dev',
          tags: ['react', 'typescript'],
          job_type: 'full_time',
          publication_date: '2026-08-15T00:00:00',
          candidate_required_location: 'Worldwide',
          description: '<p>We need a React dev.</p>',
        },
      ],
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      }),
    );

    const source = new RemotiveSource();
    const jobs = await source.fetchJobs();

    expect(jobs).toHaveLength(1);
    const job = jobs[0];
    expect(job).toBeDefined();
    if (job) {
      expect(job.title).toBe('React Developer');
      expect(job.company).toBe('Acme Corp');
      expect(job.source).toBe('remotive');
      expect(job.location).toBe('Worldwide');
      expect(job.id).toBe(''); // ID assigned by deduplicator
    }
  });

  it('throws when Remotive returns non-ok status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      }),
    );

    const source = new RemotiveSource();
    await expect(source.fetchJobs()).rejects.toThrow('Remotive HTTP 503');
  });

  it('returns empty array when jobs array is empty', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ jobs: [] }),
      }),
    );

    const source = new RemotiveSource();
    const jobs = await source.fetchJobs();
    expect(jobs).toHaveLength(0);
  });

  it('uses "Remote" as location fallback when candidate_required_location is empty', async () => {
    const mockResponse = {
      jobs: [
        {
          id: 2,
          url: 'https://remotive.com/job/2',
          title: 'UI Developer',
          company_name: 'Foo Inc',
          category: 'software-dev',
          tags: [],
          job_type: 'full_time',
          publication_date: '2026-08-15T00:00:00',
          candidate_required_location: '',
          description: 'Join us.',
        },
      ],
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      }),
    );

    const source = new RemotiveSource();
    const jobs = await source.fetchJobs();
    expect(jobs[0]?.location).toBe('Remote');
  });
});

// ── GreenhouseSource ──────────────────────────────────────────────────────────

describe('GreenhouseSource', () => {
  it('returns empty array for a 404 company (company not on Greenhouse)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    );

    const source = new GreenhouseSource(['nonexistent-company']);
    const jobs = await source.fetchJobs();
    expect(jobs).toHaveLength(0);
  });

  it('maps greenhouse response to Job[]', async () => {
    const mockResponse = {
      jobs: [
        {
          id: 12345,
          title: 'Frontend Engineer',
          location: { name: 'Bangalore, India' },
          absolute_url: 'https://boards.greenhouse.io/stripe/jobs/12345',
          content: '<p>We need a React developer.</p>',
          updated_at: '2026-08-15T10:00:00Z',
          departments: [{ name: 'Engineering' }],
        },
      ],
      meta: { total: 1 },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      }),
    );

    const source = new GreenhouseSource(['stripe']);
    const jobs = await source.fetchJobs();

    expect(jobs).toHaveLength(1);
    const job = jobs[0];
    expect(job?.title).toBe('Frontend Engineer');
    expect(job?.source).toBe('greenhouse');
    expect(job?.company).toBe('stripe');
    expect(job?.location).toBe('Bangalore, India');
  });
});

// ── HimalayasSource ───────────────────────────────────────────────────────────

describe('HimalayasSource', () => {
  it('maps response to Job[] on success', async () => {
    const mockResponse = {
      jobs: [
        {
          id: 'h1',
          title: 'React Frontend Engineer',
          company: { name: 'HimaCo' },
          location: 'Remote',
          url: 'https://himalayas.app/jobs/h1',
          applyUrl: 'https://himacо.com/apply',
          descriptionHtml: '<p>Build with React.</p>',
          postedAt: '2026-08-15T00:00:00Z',
          employmentType: 'full-time',
        },
      ],
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse),
      }),
    );

    const source = new HimalayasSource();
    const jobs = await source.fetchJobs();

    // 3 queries × 1 job each (same mock response)
    expect(jobs.length).toBeGreaterThanOrEqual(1);
    const job = jobs[0];
    expect(job?.title).toBe('React Frontend Engineer');
    expect(job?.company).toBe('HimaCo');
    expect(job?.source).toBe('himalayas');
    expect(job?.location).toBe('Remote');
    expect(job?.postedAt).toBeInstanceOf(Date);
  });

  it('returns partial results when one query fails', async () => {
    let callCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 2) {
          return Promise.resolve({ ok: false, status: 503 });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ jobs: [] }),
        });
      }),
    );

    const source = new HimalayasSource();
    // Should not throw — failed queries are caught internally
    const jobs = await source.fetchJobs();
    expect(Array.isArray(jobs)).toBe(true);
  });

  it('handles empty jobs array gracefully', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ jobs: [] }),
      }),
    );

    const source = new HimalayasSource();
    const jobs = await source.fetchJobs();
    expect(jobs).toHaveLength(0);
  });
});

// ── RemoteOKSource ────────────────────────────────────────────────────────────

describe('RemoteOKSource', () => {
  it('maps response to Job[] and skips metadata element', async () => {
    const mockData = [
      { legal: 'RemoteOK Terms of Service' }, // metadata — must be skipped
      {
        id: '100',
        position: 'Frontend React Developer',
        company: 'RemoteCo',
        location: 'Worldwide',
        description: 'React dev needed.',
        url: 'https://remoteok.com/jobs/100',
        apply_url: 'https://remoteco.com/apply',
        date: '2026-08-15T00:00:00+00:00',
        tags: ['react', 'typescript'],
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockData),
      }),
    );

    const source = new RemoteOKSource();
    const jobs = await source.fetchJobs();

    expect(jobs).toHaveLength(1);
    const job = jobs[0];
    expect(job?.title).toBe('Frontend React Developer');
    expect(job?.company).toBe('RemoteCo');
    expect(job?.source).toBe('remoteok');
    expect(job?.url).toBe('https://remoteco.com/apply');
    expect(job?.postedAt).toBeInstanceOf(Date);
  });

  it('uses epoch timestamp when date field is absent', async () => {
    const epochSec = Math.floor(Date.now() / 1000) - 3600; // 1h ago
    const mockData = [
      { legal: 'Terms' },
      {
        id: '200',
        position: 'UI Engineer',
        company: 'EpochCo',
        epoch: epochSec,
        url: 'https://remoteok.com/jobs/200',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockData),
      }),
    );

    const source = new RemoteOKSource();
    const jobs = await source.fetchJobs();

    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.postedAt).toBeInstanceOf(Date);
    // Epoch-based date should be close to 1h ago
    const diff = Date.now() - (jobs[0]?.postedAt?.getTime() ?? 0);
    expect(diff).toBeGreaterThan(3500 * 1000);
    expect(diff).toBeLessThan(3700 * 1000);
  });

  it('throws on non-ok response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 429 }),
    );

    const source = new RemoteOKSource();
    await expect(source.fetchJobs()).rejects.toThrow('RemoteOK HTTP 429');
  });
});

// ── fetchAllJobs — error isolation ────────────────────────────────────────────

describe('fetchAllJobs — error isolation', () => {
  it('returns jobs from working sources even when one source fails', async () => {
    let callCount = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        callCount++;
        // Remotive (the true public API, no company slug in URL) succeeds
        if (String(url).includes('remotive.com')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({
                jobs: [
                  {
                    id: 99,
                    url: 'https://remotive.com/job/99',
                    title: 'React Developer',
                    company_name: 'Good Co',
                    category: 'software-dev',
                    tags: [],
                    job_type: 'full_time',
                    publication_date: '2026-08-17T00:00:00',
                    candidate_required_location: 'Remote',
                    description: 'React dev needed.',
                  },
                ],
              }),
          });
        }
        // All other sources (Greenhouse, Lever, Ashby) fail
        return Promise.reject(new Error('Network error'));
      }),
    );

    // Should not throw — error isolation via Promise.allSettled
    const jobs = await fetchAllJobs();

    // At least the Remotive job should come through
    expect(jobs.length).toBeGreaterThan(0);
    const remotiveJob = jobs.find((j) => j.source === 'remotive');
    expect(remotiveJob).toBeDefined();
  });
});
