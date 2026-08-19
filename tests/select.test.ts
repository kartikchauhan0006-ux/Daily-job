import { describe, it, expect } from 'vitest';
import { selectJobs } from '../src/ranking/select.js';
import { normalizeJob } from '../src/normalize/normalizeJob.js';
import type { Job, RankedJob } from '../src/types.js';

function ranked(overrides: Partial<Job> & { matchScore: number }): RankedJob {
  const { matchScore, ...jobFields } = overrides;
  const base = normalizeJob({
    id: Math.random().toString(36).slice(2),
    title: 'Frontend Engineer',
    company: 'TestCo',
    location: 'Remote - United States',
    description: 'React and TypeScript.',
    url: 'https://example.com',
    source: 'greenhouse',
    ...jobFields,
  });
  return { ...base, matchScore, matchedSkills: [], reasons: [] };
}

describe('selectJobs', () => {
  it('applies the score threshold', () => {
    const { selected, qualified } = selectJobs(
      [ranked({ matchScore: 80 }), ranked({ matchScore: 20 })],
      { minScore: 45, maxJobs: 10, maxPerCompany: 10 },
    );
    expect(qualified).toBe(1);
    expect(selected).toHaveLength(1);
  });

  it('caps the total', () => {
    const jobs = Array.from({ length: 40 }, (_, i) => ranked({ matchScore: 60, company: `Co${i}` }));
    expect(selectJobs(jobs, { minScore: 45, maxJobs: 25, maxPerCompany: 3 }).selected).toHaveLength(25);
  });

  it('caps per company so one board cannot fill the digest', () => {
    const jobs = Array.from({ length: 10 }, (_, i) =>
      ranked({ matchScore: 60, company: 'Stripe', title: `Frontend Engineer ${i}` }),
    );
    const { selected } = selectJobs(jobs, { minScore: 45, maxJobs: 25, maxPerCompany: 3 });
    expect(selected).toHaveLength(3);
  });

  it('reserves slots for India-applicable roles even when they score lower', () => {
    const foreign = Array.from({ length: 25 }, (_, i) =>
      ranked({ matchScore: 90, company: `Foreign${i}`, location: 'Remote - United States' }),
    );
    const indian = ranked({ matchScore: 50, company: 'Razorpay', location: 'Bengaluru, India' });
    const { selected } = selectJobs([...foreign, indian], {
      minScore: 45,
      maxJobs: 25,
      maxPerCompany: 3,
      reserveForEligible: 5,
    });
    expect(selected.some((j) => j.company === 'Razorpay')).toBe(true);
  });

  it('does not waste reserved slots when no eligible jobs exist', () => {
    const foreign = Array.from({ length: 25 }, (_, i) =>
      ranked({ matchScore: 70, company: `Foreign${i}` }),
    );
    const { selected } = selectJobs(foreign, {
      minScore: 45,
      maxJobs: 25,
      maxPerCompany: 3,
      reserveForEligible: 8,
    });
    expect(selected).toHaveLength(25);
  });

  it('returns results sorted by score descending', () => {
    const jobs = [ranked({ matchScore: 50, company: 'A' }), ranked({ matchScore: 90, company: 'B' })];
    const { selected } = selectJobs(jobs, { minScore: 45, maxJobs: 10, maxPerCompany: 3 });
    expect(selected[0]?.matchScore).toBe(90);
  });

  it('never returns the same job twice across both passes', () => {
    const indian = ranked({ matchScore: 90, company: 'Razorpay', location: 'Bengaluru, India' });
    const { selected } = selectJobs([indian], {
      minScore: 45,
      maxJobs: 25,
      maxPerCompany: 3,
      reserveForEligible: 5,
    });
    expect(selected).toHaveLength(1);
  });
});
