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

// ── Level-1 / below-band titles ───────────────────────────────────────────────

describe('filterJob — below-band level titles', () => {
  /**
   * `TITLE_TIER2` explicitly admits "engineer [1-4]", so before the level-1
   * reject patterns existed "Software Engineer I" and "SDE-1" cleared the
   * filter and were then scored as `unspecified` seniority (0.7 fit) —
   * competing for a digest slot on equal terms with an in-band role.
   */
  it('rejects level-1 titles', () => {
    for (const title of [
      'Software Engineer I',
      'Software Engineer - I',
      'Developer 1',
      'SDE-1',
      'SDE 1',
      'SWE I',
      'Associate Software Engineer',
      'Associate Frontend Developer',
    ]) {
      const result = filterJob(makeJob({ title }));
      expect(result.passed, title).toBe(false);
      expect(result.bucket, title).toBe('seniority');
    }
  });

  it('keeps level-2 and above, which the same patterns must not catch', () => {
    for (const title of [
      'Software Engineer II',
      'Software Engineer III',
      'Software Engineer IV',
      'SDE 2',
      'SDE II',
      'Developer 3',
      'Engineer 2',
    ]) {
      expect(filterJob(makeJob({ title })).passed, title).toBe(true);
    }
  });

  it('does not mistake a trailing region or number for a level', () => {
    for (const title of [
      'Frontend Engineer, India',
      'Frontend Engineer 10',
      'Frontend Engineer, Team 3',
    ]) {
      expect(filterJob(makeJob({ title })).passed, title).toBe(true);
    }
  });
});

// ── Experience ceiling ────────────────────────────────────────────────────────

describe('filterJob — experience ceiling at 6 years', () => {
  it('keeps a stretch posting at the ceiling', () => {
    // "6+ years" is a stretch for a 3.6-YOE candidate, not a disqualification.
    expect(yoeCouldFit({ yoe: [{ min: 6, raw: '6+ years' }] })).toBe(true);
  });

  it('rejects a posting one year past the ceiling', () => {
    // Previously the slack was 3 on a target max of 6, so even "9+ years"
    // cleared the filter and then wasted a digest slot.
    expect(yoeCouldFit({ yoe: [{ min: 7, raw: '7+ years' }] })).toBe(false);
    expect(yoeCouldFit({ yoe: [{ min: 8, raw: '8+ years' }] })).toBe(false);
    expect(yoeCouldFit({ yoe: [{ min: 9, raw: '9+ years' }] })).toBe(false);
  });

  it('rejects a 7+ years posting end to end', () => {
    const job = makeJob({
      description: `${REACT_JD} You will need at least 7 years of professional experience.`,
    });
    const result = filterJob(job);
    expect(result.passed).toBe(false);
    expect(result.bucket).toBe('experience');
  });

  it('keeps an explicit range that straddles the ceiling', () => {
    expect(yoeCouldFit({ yoe: [{ min: 5, max: 8, raw: '5-8 years' }] })).toBe(true);
  });
});

// ── Frontend evidence gate ────────────────────────────────────────────────────

describe('filterJob — strong vs weak frontend evidence', () => {
  it('rejects a backend posting that only name-drops weak markers', () => {
    // The exact false positive the old "any 2 markers" rule allowed: no
    // frontend content at all, but "REST API" and "browser" are on the list.
    const job = makeJob({
      title: 'Software Engineer',
      description:
        'Own our Go microservices on Kubernetes. You will design a REST API ' +
        'consumed by a browser client and tune Kafka throughput.',
    });
    const result = filterJob(job);
    expect(result.passed).toBe(false);
    expect(result.bucket).toBe('no-frontend-signal');
  });

  it('accepts a posting on a single strong marker', () => {
    const job = makeJob({
      title: 'Software Engineer',
      description: 'You will work in our React codebase alongside the platform team.',
    });
    expect(filterJob(job).passed).toBe(true);
  });

  it('accepts a posting carrying enough weak markers to add up', () => {
    const job = makeJob({
      title: 'Software Engineer',
      description:
        'Write TypeScript and CSS for a responsive web application, tuning it ' +
        'for accessibility across the DOM.',
    });
    expect(filterJob(job).passed).toBe(true);
  });
});

// ── Off-stack frameworks are scored down, not filtered out ────────────────────

describe('filterJob — off-stack frameworks survive the filter', () => {
  it('keeps Vue, Svelte and Angular titles for the scorer to rank down', () => {
    // A JD reading "React, Vue or Angular" must not be thrown away.
    for (const title of ['Vue.js Engineer', 'Svelte Developer', 'Angular Developer']) {
      expect(filterJob(makeJob({ title })).passed, title).toBe(true);
    }
  });
});
