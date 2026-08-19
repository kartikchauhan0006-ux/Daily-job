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
  it('maps the real API shape to Job[]', async () => {
    // Verified against the live API. The previous mock used `company: { name }`
    // and `postedAt`, neither of which the API returns — which is exactly why
    // the source threw on every request in production while its test passed.
    const mockResponse = {
      offset: 0,
      limit: 20,
      totalCount: 1,
      jobs: [
        {
          title: 'React Frontend Engineer',
          companyName: 'HimaCo',
          companySlug: 'himaco',
          description: '<p>Build with React.</p>',
          locationRestrictions: ['India'],
          seniority: ['Mid-level'],
          employmentType: 'Full Time',
          categories: ['Frontend-Engineering'],
          pubDate: 1787158810,
          applicationLink: 'https://himalayas.app/companies/himaco/jobs/react-frontend-engineer',
          guid: 'https://himalayas.app/companies/himaco/jobs/react-frontend-engineer',
        },
      ],
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(mockResponse) }),
    );

    const jobs = await new HimalayasSource(1).fetchJobs();

    expect(jobs).toHaveLength(1);
    const job = jobs[0];
    expect(job?.title).toBe('React Frontend Engineer');
    expect(job?.company).toBe('HimaCo');
    expect(job?.source).toBe('himalayas');
    expect(job?.location).toBe('India');
    expect(job?.locationRestrictions).toEqual(['India']);
    expect(job?.postedAt).toBeInstanceOf(Date);
    expect(job?.url).toContain('himalayas.app');
  });

  it('derives the company from the slug when companyName is the "name" placeholder', () => {
    // The live API returns the literal string "name" for many records. Left
    // uncorrected this also corrupts dedup, which keys on company + title.
    const mockResponse = {
      offset: 0,
      limit: 20,
      totalCount: 1,
      jobs: [
        {
          title: 'Senior Frontend Engineer',
          companyName: 'name',
          companySlug: 'included-health',
          description: '<p>React.</p>',
          pubDate: 1787158810,
          guid: 'https://himalayas.app/x',
        },
      ],
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(mockResponse) }),
    );

    return new HimalayasSource(1).fetchJobs().then((jobs) => {
      expect(jobs[0]?.company).toBe('Included Health');
    });
  });

  it('stops paging on the first empty page', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ jobs: [] }) });
    vi.stubGlobal('fetch', fetchMock);

    const jobs = await new HimalayasSource(10).fetchJobs();
    expect(jobs).toHaveLength(0);
    // Should not have burned all 10 page requests.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps earlier pages when a later page fails', async () => {
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        call++;
        if (call === 1) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                jobs: [{ title: 'Frontend Engineer', companyName: 'A', guid: 'u', pubDate: 1 }],
              }),
          });
        }
        return Promise.resolve({ ok: false, status: 503 });
      }),
    );

    const jobs = await new HimalayasSource(2).fetchJobs();
    expect(jobs).toHaveLength(1);
  });

  it('skips records missing both companyName and companySlug', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ jobs: [{ title: 'Orphan role' }] }),
      }),
    );
    expect(await new HimalayasSource(1).fetchJobs()).toHaveLength(0);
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
  it('returns jobs from working sources even when one source throws', async () => {
    // Keep the Himalayas page budget tiny; otherwise its retry/backoff across
    // 75 pages dominates the test runtime.
    process.env['HIMALAYAS_PAGES'] = '1';

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        const u = String(url);
        if (u.includes('remotive.com')) {
          return Promise.resolve({
            ok: true,
            status: 200,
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
        // Himalayas hard-fails; everything else 404s (a dead slug, not retried).
        if (u.includes('himalayas.app')) return Promise.reject(new Error('Network error'));
        return Promise.resolve({ ok: false, status: 404 });
      }),
    );

    const jobs = await fetchAllJobs();

    expect(jobs.length).toBeGreaterThan(0);
    expect(jobs.find((j) => j.source === 'remotive')).toBeDefined();

    delete process.env['HIMALAYAS_PAGES'];
  }, 30_000);
});
