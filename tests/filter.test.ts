import { describe, it, expect } from 'vitest';
import { filterJob, filterJobs, filterByFreshness } from '../src/filters/jobFilter.js';
import type { Job } from '../src/types.js';

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'test-id',
    title: 'Frontend Engineer',
    company: 'TestCo',
    location: 'Remote',
    description: 'We are looking for a React developer.',
    url: 'https://example.com/job',
    source: 'greenhouse',
    ...overrides,
  };
}

// ── Title include keywords ────────────────────────────────────────────────────

describe('filterJob — title include keywords', () => {
  it('passes a job with "Frontend" in the title', () => {
    expect(filterJob(makeJob({ title: 'Frontend Engineer' })).passed).toBe(true);
  });

  it('passes a job with "React" in the title', () => {
    expect(filterJob(makeJob({ title: 'React Developer' })).passed).toBe(true);
  });

  it('passes "UI Engineer" title', () => {
    expect(filterJob(makeJob({ title: 'UI Engineer' })).passed).toBe(true);
  });

  it('passes "Next.js Developer" title', () => {
    expect(filterJob(makeJob({ title: 'Next.js Developer' })).passed).toBe(true);
  });

  it('passes "Senior Frontend Engineer" title', () => {
    // "senior" is in exclude list? No — only "senior" alone won't block; check the
    // exclude list. Looking at the filter: "staff engineer" is excluded but "senior" is not.
    expect(filterJob(makeJob({ title: 'Senior Frontend Engineer' })).passed).toBe(true);
  });

  it('rejects a pure "Backend Engineer" title', () => {
    const result = filterJob(makeJob({ title: 'Backend Engineer' }));
    expect(result.passed).toBe(false);
  });

  it('rejects "Data Scientist" title', () => {
    expect(filterJob(makeJob({ title: 'Data Scientist' })).passed).toBe(false);
  });

  it('rejects "DevOps Engineer" title', () => {
    expect(filterJob(makeJob({ title: 'DevOps Engineer' })).passed).toBe(false);
  });
});

// ── Title exclude keywords ────────────────────────────────────────────────────

describe('filterJob — title exclude keywords', () => {
  it('rejects "Flutter Developer" title', () => {
    expect(filterJob(makeJob({ title: 'Flutter Developer' })).passed).toBe(false);
  });

  it('rejects "iOS Frontend Developer" title', () => {
    expect(filterJob(makeJob({ title: 'iOS Frontend Developer' })).passed).toBe(false);
  });

  it('rejects "Android Frontend Developer" title', () => {
    expect(filterJob(makeJob({ title: 'Android Frontend Developer' })).passed).toBe(false);
  });

  it('rejects "QA Engineer" title', () => {
    expect(filterJob(makeJob({ title: 'QA Engineer' })).passed).toBe(false);
  });

  it('rejects "Frontend Engineering Manager" title', () => {
    expect(filterJob(makeJob({ title: 'Frontend Engineering Manager' })).passed).toBe(false);
  });

  it('rejects "Junior Frontend Developer" title', () => {
    expect(filterJob(makeJob({ title: 'Junior Frontend Developer' })).passed).toBe(false);
  });

  it('rejects "Staff Frontend Engineer" title', () => {
    expect(filterJob(makeJob({ title: 'Staff Frontend Engineer' })).passed).toBe(false);
  });

  it('rejects "Principal React Engineer" title', () => {
    expect(filterJob(makeJob({ title: 'Principal React Engineer' })).passed).toBe(false);
  });
});

// ── Experience range ──────────────────────────────────────────────────────────

describe('filterJob — experience range', () => {
  it('passes when description mentions 3-5 years', () => {
    const job = makeJob({ description: 'Requires 3-5 years of experience with React.' });
    expect(filterJob(job).passed).toBe(true);
  });

  it('passes when description mentions 4-7 years (overlaps [3,6])', () => {
    const job = makeJob({ description: 'Requires 4-7 years of experience.' });
    expect(filterJob(job).passed).toBe(true);
  });

  it('passes when description mentions 4+ years', () => {
    const job = makeJob({ description: 'You should have 4+ years of experience.' });
    expect(filterJob(job).passed).toBe(true);
  });

  it('passes when no experience requirement is mentioned', () => {
    const job = makeJob({ description: 'Join our team to build amazing things with React.' });
    expect(filterJob(job).passed).toBe(true);
  });

  it('rejects when description requires 8+ years', () => {
    const job = makeJob({ description: 'Must have 8+ years of professional experience.' });
    expect(filterJob(job).passed).toBe(false);
  });

  it('rejects when description requires 7-10 years', () => {
    const job = makeJob({ description: 'Looking for 7-10 years of experience.' });
    expect(filterJob(job).passed).toBe(false);
  });
});

// ── Batch filter ──────────────────────────────────────────────────────────────

describe('filterJobs (batch)', () => {
  it('returns only passing jobs from a mixed batch', () => {
    const jobs: Job[] = [
      makeJob({ title: 'Frontend Engineer' }),
      makeJob({ title: 'Backend Developer' }),
      makeJob({ title: 'React Developer' }),
      makeJob({ title: 'DevOps Engineer' }),
      makeJob({ title: 'QA Engineer' }),
      makeJob({ title: 'Flutter Developer' }),
    ];
    const result = filterJobs(jobs);
    expect(result).toHaveLength(2);
    const titles = result.map((j) => j.title);
    expect(titles).toContain('Frontend Engineer');
    expect(titles).toContain('React Developer');
  });

  it('returns empty array when all jobs fail the filter', () => {
    const jobs: Job[] = [
      makeJob({ title: 'Data Engineer' }),
      makeJob({ title: 'Machine Learning Engineer' }),
      makeJob({ title: 'Android Developer' }),
    ];
    expect(filterJobs(jobs)).toHaveLength(0);
  });
});

// ── Freshness filter ──────────────────────────────────────────────────────────

describe('filterByFreshness', () => {
  it('keeps jobs posted within the time window', () => {
    const job = makeJob({ postedAt: new Date(Date.now() - 12 * 60 * 60 * 1000) }); // 12h ago
    expect(filterByFreshness([job], 48)).toHaveLength(1);
  });

  it('removes jobs posted outside the time window', () => {
    const job = makeJob({ postedAt: new Date(Date.now() - 72 * 60 * 60 * 1000) }); // 72h ago
    expect(filterByFreshness([job], 48)).toHaveLength(0);
  });

  it('keeps jobs with no postedAt date (benefit of the doubt)', () => {
    const job = makeJob(); // no postedAt
    expect(filterByFreshness([job], 48)).toHaveLength(1);
  });

  it('correctly handles a mix of fresh, stale, and dateless jobs', () => {
    const jobs = [
      makeJob({ postedAt: new Date(Date.now() - 10 * 60 * 60 * 1000) }), // 10h → keep
      makeJob({ postedAt: new Date(Date.now() - 96 * 60 * 60 * 1000) }), // 96h → drop
      makeJob(), // no date → keep
    ];
    expect(filterByFreshness(jobs, 48)).toHaveLength(2);
  });
});
