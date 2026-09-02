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

describe('selectJobs — location eligibility', () => {
  it('reserves slots for NCR and other-India roles alike', () => {
    // `india-other` needs relocation and scores lower than NCR, but it is
    // still applicable — it must compete for the reserved slots rather than
    // being treated like a US-only posting.
    const foreign = Array.from({ length: 25 }, (_, i) =>
      ranked({ matchScore: 95, company: `Foreign${i}`, location: 'Remote - United States' }),
    );
    const ncr = ranked({ matchScore: 50, company: 'OfBusiness', location: 'Gurgaon, India' });
    const other = ranked({ matchScore: 49, company: 'Swiggy', location: 'Bengaluru, India' });
    const remoteOpen = ranked({ matchScore: 48, company: 'Remote Co', location: 'Remote - Worldwide' });

    const { selected } = selectJobs([...foreign, ncr, other, remoteOpen], {
      minScore: 45,
      maxJobs: 25,
      maxPerCompany: 3,
      reserveForEligible: 5,
    });

    for (const company of ['OfBusiness', 'Swiggy', 'Remote Co']) {
      expect(selected.some((j) => j.company === company), company).toBe(true);
    }
  });

  it('does not reserve slots for region-fenced or foreign on-site roles', () => {
    const eu = ranked({ matchScore: 50, company: 'EuCo', location: 'Remote - Europe' });
    const berlin = ranked({ matchScore: 50, company: 'BerlinCo', location: 'Berlin, Germany' });
    const high = Array.from({ length: 25 }, (_, i) =>
      ranked({ matchScore: 90, company: `Other${i}`, location: 'Remote - United States' }),
    );
    const { selected } = selectJobs([...high, eu, berlin], {
      minScore: 45,
      maxJobs: 25,
      maxPerCompany: 3,
      reserveForEligible: 5,
    });
    // Both are below the 25 higher-scoring jobs and get no reserved slot.
    expect(selected.some((j) => j.company === 'EuCo')).toBe(false);
    expect(selected.some((j) => j.company === 'BerlinCo')).toBe(false);
  });
});
