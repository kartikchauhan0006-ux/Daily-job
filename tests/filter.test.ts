import { describe, it, expect } from 'vitest';
import { filterJob, filterJobs, filterByFreshness, yoeCouldFit, titleIsPlausible } from '../src/filters/jobFilter.js';
import { normalizeJob } from '../src/normalize/normalizeJob.js';
import type { Job } from '../src/types.js';

const REACT_JD =
  'We are looking for a React developer to build our web application with ' +
  'TypeScript, Next.js, Tailwind CSS and a shared design system in the browser.';

function makeJob(overrides: Partial<Job> = {}) {
  return normalizeJob({
    id: 'test-id',
    title: 'Frontend Engineer',
    company: 'TestCo',
    location: 'Remote',
    description: REACT_JD,
    url: 'https://example.com/job',
    source: 'greenhouse',
    ...overrides,
  });
}

// ── The core behaviour change: titles no longer gate ─────────────────────────

describe('filterJob — generic titles are no longer rejected', () => {
  it('keeps a generic "Software Engineer" whose description is frontend work', () => {
    expect(filterJob(makeJob({ title: 'Software Engineer' })).passed).toBe(true);
  });

  it('keeps "Full Stack Engineer"', () => {
    expect(filterJob(makeJob({ title: 'Full Stack Engineer' })).passed).toBe(true);
  });

  it('keeps "Product Engineer"', () => {
    expect(filterJob(makeJob({ title: 'Product Engineer' })).passed).toBe(true);
  });

  it('keeps "Member of Technical Staff" (an IC title, not a Staff Engineer)', () => {
    expect(filterJob(makeJob({ title: 'Member of Technical Staff' })).passed).toBe(true);
  });

  it('keeps explicit frontend titles', () => {
    for (const title of ['Frontend Engineer', 'React Developer', 'UI Engineer', 'Web Developer']) {
      expect(filterJob(makeJob({ title })).passed, title).toBe(true);
    }
  });

  it('rejects a generic title with no frontend signal anywhere', () => {
    const job = makeJob({
      title: 'Software Engineer',
      description: 'Write Go services and manage Kafka pipelines on Kubernetes.',
    });
    expect(filterJob(job).passed).toBe(false);
    expect(filterJob(job).bucket).toBe('no-frontend-signal');
  });
});

// ── Hard rejects ──────────────────────────────────────────────────────────────

describe('filterJob — hard rejects', () => {
  it('rejects non-IC leadership roles', () => {
    for (const title of ['Engineering Manager', 'Director of Engineering', 'Head of Frontend', 'VP, Engineering']) {
      expect(filterJob(makeJob({ title })).passed, title).toBe(false);
    }
  });

  it('rejects out-of-band seniority', () => {
    for (const title of [
      'Junior Frontend Developer',
      'Frontend Engineering Intern',
      'Software Engineer, New Grad',
      'Staff Frontend Engineer',
      'Principal React Engineer',
      'Frontend Architect',
    ]) {
      expect(filterJob(makeJob({ title })).passed, title).toBe(false);
    }
  });

  it('rejects non-engineering functions', () => {
    for (const title of ['Technical Recruiter', 'Product Manager', 'Product Designer', 'Solutions Engineer']) {
      expect(filterJob(makeJob({ title })).passed, title).toBe(false);
    }
  });

  it('rejects other engineering domains even when the JD name-drops React', () => {
    // These all previously scored in the 60s-70s because a frontend-flavoured
    // description redeemed them.
    for (const title of [
      'Software Engineer - C++',
      'Senior Backend Software Engineer',
      'Senior Data Engineer',
      'DevOps Engineer',
      'QA Engineer',
      'Security Engineer',
      'Lead Software Engineer - Mobile (Android)',
      'iOS Engineer',
    ]) {
      const result = filterJob(makeJob({ title }));
      expect(result.passed, title).toBe(false);
      expect(result.bucket, title).toBe('wrong-domain');
    }
  });

  it('does not reject on "ios" appearing inside another word', () => {
    // "Studios" contains "ios" — the old substring check rejected this.
    expect(filterJob(makeJob({ title: 'Frontend Engineer, Game Studios' })).passed).toBe(true);
  });

  it('keeps React Native as an adjacent role when the JD is React-heavy', () => {
    expect(filterJob(makeJob({ title: 'React Native Engineer' })).passed).toBe(true);
  });
});

// ── Experience range ──────────────────────────────────────────────────────────

describe('yoeCouldFit', () => {
  it('passes when no requirement is stated', () => {
    expect(yoeCouldFit({ yoe: [] })).toBe(true);
  });

  it('passes an in-band range', () => {
    expect(yoeCouldFit({ yoe: [{ min: 3, max: 5, raw: '3-5 years' }] })).toBe(true);
  });

  it('passes an overlapping range', () => {
    expect(yoeCouldFit({ yoe: [{ min: 4, max: 7, raw: '4-7 years' }] })).toBe(true);
  });

  it('passes a reachable open-ended minimum', () => {
    expect(yoeCouldFit({ yoe: [{ min: 4, raw: '4+ years' }] })).toBe(true);
  });

  it('rejects a far-out-of-band minimum', () => {
    expect(yoeCouldFit({ yoe: [{ min: 15, raw: '15+ years' }] })).toBe(false);
  });

  it('accepts the job when ANY stated requirement fits', () => {
    // Regression: the old implementation returned on the first regex match, so
    // a stray "12+ years" earlier in the text rejected the whole posting.
    expect(
      yoeCouldFit({
        yoe: [
          { min: 12, raw: '12+ years' },
          { min: 3, max: 6, raw: '3-6 years' },
        ],
      }),
    ).toBe(true);
  });
});

describe('filterJob — experience in context', () => {
  it('keeps a job whose only large year figure is not a requirement', () => {
    const job = makeJob({
      description: `${REACT_JD} Our company was founded 15 years ago. Requires 4 years of experience.`,
    });
    expect(filterJob(job).passed).toBe(true);
  });

  it('rejects a job that genuinely requires 15+ years', () => {
    const job = makeJob({
      description: `${REACT_JD} You must have 15+ years of professional experience.`,
    });
    expect(filterJob(job).passed).toBe(false);
  });
});

// ── titleIsPlausible ──────────────────────────────────────────────────────────

describe('titleIsPlausible', () => {
  it('agrees with filterJob on rejected titles', () => {
    expect(titleIsPlausible('Engineering Manager')).toBe(false);
    expect(titleIsPlausible('Senior Data Engineer')).toBe(false);
    expect(titleIsPlausible('Sales Manager')).toBe(false);
  });

  it('never drops a title the full filter would keep', () => {
    for (const title of ['Frontend Engineer', 'Software Engineer', 'Full Stack Engineer']) {
      expect(titleIsPlausible(title), title).toBe(true);
    }
  });
});

// ── Batch ─────────────────────────────────────────────────────────────────────

describe('filterJobs (batch)', () => {
  it('returns passing jobs and tallies rejection buckets', () => {
    const jobs = [
      makeJob({ title: 'Frontend Engineer' }),
      makeJob({ title: 'Senior Data Engineer' }),
      makeJob({ title: 'React Developer' }),
      makeJob({ title: 'Engineering Manager' }),
    ];
    const { passed, rejections } = filterJobs(jobs);
    expect(passed).toHaveLength(2);
    expect(rejections['wrong-domain']).toBe(1);
    expect(rejections['non-ic']).toBe(1);
  });
});

// ── Freshness ─────────────────────────────────────────────────────────────────

describe('filterByFreshness', () => {
  it('keeps jobs inside the window', () => {
    expect(filterByFreshness([makeJob({ postedAt: new Date(Date.now() - 12 * 3600_000) })], 48)).toHaveLength(1);
  });

  it('removes jobs outside the window', () => {
    expect(filterByFreshness([makeJob({ postedAt: new Date(Date.now() - 72 * 3600_000) })], 48)).toHaveLength(0);
  });

  it('keeps jobs with no date', () => {
    expect(filterByFreshness([makeJob()], 48)).toHaveLength(1);
  });

  it('keeps jobs with an unparseable date rather than silently dropping them', () => {
    expect(filterByFreshness([makeJob({ postedAt: new Date('nonsense') })], 48)).toHaveLength(1);
  });
});
