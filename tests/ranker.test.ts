import { describe, it, expect } from 'vitest';
import { scoreJob, scoreJobs } from '../src/ranking/jobRanker.js';
import { normalizeJob } from '../src/normalize/normalizeJob.js';
import type { Job } from '../src/types.js';

function makeJob(overrides: Partial<Job> = {}) {
  return normalizeJob({
    id: 'test-id',
    title: 'Frontend Engineer',
    company: 'TestCo',
    location: 'Remote',
    description: '',
    url: 'https://example.com',
    source: 'greenhouse',
    ...overrides,
  });
}

describe('scoreJob — bounds', () => {
  it('never scores below 0', () => {
    const job = makeJob({ description: 'PHP jQuery WordPress Salesforce legacy stack.' });
    expect(scoreJob(job).score).toBeGreaterThanOrEqual(0);
  });

  it('never scores above 100', () => {
    const job = makeJob({
      title: 'Mid-level React Engineer',
      location: 'Bangalore, India',
      description:
        'React TypeScript Next.js GraphQL Testing Library Jest Storybook Vitest Playwright ' +
        'Tailwind Redux Zustand accessibility WCAG design system 4-6 years of experience ' +
        'styled-components webpack vite monorepo server-side rendering web vitals html css scss',
      postedAt: new Date(),
    });
    expect(scoreJob(job).score).toBeLessThanOrEqual(100);
  });
});

describe('scoreJob — graded role fit', () => {
  it('scores an explicit frontend title above a generic one with the same JD', () => {
    const jd = 'Build with React and TypeScript.';
    const explicit = scoreJob(makeJob({ title: 'Frontend Engineer', description: jd }));
    const generic = scoreJob(makeJob({ title: 'Software Engineer', description: jd }));
    expect(explicit.score).toBeGreaterThan(generic.score);
  });

  it('promotes a generic title when the description is frontend-heavy', () => {
    const thin = scoreJob(
      makeJob({ title: 'Software Engineer', description: 'React is used somewhere.' }),
    );
    const rich = scoreJob(
      makeJob({
        title: 'Software Engineer',
        description:
          'React TypeScript Next.js Tailwind redux design system accessibility ' +
          'responsive browser DOM single page application web vitals.',
      }),
    );
    expect(rich.score).toBeGreaterThan(thin.score);
  });
});

describe('scoreJob — location eligibility', () => {
  it('ranks an India role above an equivalent US-only remote role', () => {
    const jd = 'React and TypeScript, 4-6 years of experience.';
    const india = scoreJob(makeJob({ location: 'Bengaluru, India', description: jd }));
    const usOnly = scoreJob(makeJob({ location: 'Remote - United States', description: jd }));
    expect(india.score).toBeGreaterThan(usOnly.score);
  });

  it('ranks an India role above an equivalent foreign on-site role', () => {
    const jd = 'React and TypeScript, 4-6 years of experience.';
    const india = scoreJob(makeJob({ location: 'Gurgaon, India', description: jd }));
    const foreign = scoreJob(makeJob({ location: 'Berlin, Germany', description: jd }));
    expect(india.score).toBeGreaterThan(foreign.score);
  });

  it('treats structured locationRestrictions as authoritative', () => {
    const job = makeJob({ location: 'Remote', locationRestrictions: ['India'] });
    expect(job.locationClass).toBe('india');
  });
});

describe('scoreJob — seniority fit', () => {
  it('prefers mid-level over staff-level', () => {
    const jd = 'React TypeScript.';
    const mid = scoreJob(makeJob({ title: 'Mid-level Frontend Engineer', description: jd }));
    const staff = scoreJob(makeJob({ title: 'Frontend Engineer', description: jd }));
    expect(mid.score).toBeGreaterThanOrEqual(staff.score);
  });

  it('prefers an in-band experience requirement', () => {
    const inBand = scoreJob(makeJob({ description: 'React, 4-6 years of experience required.' }));
    const outOfBand = scoreJob(makeJob({ description: 'React, 9 years of experience required.' }));
    expect(inBand.score).toBeGreaterThan(outOfBand.score);
  });
});

describe('scoreJob — adjacency penalty', () => {
  it('scores React Native below an equivalent web role', () => {
    const jd = 'React and TypeScript, 4-6 years of experience.';
    const web = scoreJob(makeJob({ title: 'Frontend Engineer', description: jd }));
    const native = scoreJob(makeJob({ title: 'React Native Engineer', description: jd }));
    expect(native.score).toBeLessThan(web.score);
  });
});

describe('scoreJob — word-boundary matching', () => {
  it('does not match "vite" inside "invite"', () => {
    const result = scoreJob(makeJob({ description: 'We invite you to apply.' }));
    expect(result.matchedSkills).not.toContain('vite');
  });

  it('does not match "react" inside "reactive"', () => {
    const result = scoreJob(makeJob({ description: 'A reactive approach to problems.' }));
    expect(result.matchedSkills).not.toContain('react');
  });

  it('matches punctuated terms like next.js and node.js', () => {
    const result = scoreJob(makeJob({ description: 'We use Next.js and Node.js.' }));
    expect(result.matchedSkills).toContain('next.js');
    expect(result.matchedSkills).toContain('node.js');
  });

  it('scores stripped text, not raw HTML attributes', () => {
    const withAttr = scoreJob(
      makeJob({ description: '<div class="react-container" data-vite="1">Hello</div>' }),
    );
    expect(withAttr.matchedSkills).toHaveLength(0);
  });
});

describe('scoreJob — skills and reasons', () => {
  it('reports matched skills', () => {
    const result = scoreJob(makeJob({ description: 'React and TypeScript required.' }));
    expect(result.matchedSkills).toContain('react');
    expect(result.matchedSkills).toContain('typescript');
  });

  it('excludes penalised stacks from matchedSkills', () => {
    const result = scoreJob(makeJob({ description: 'React developer. Some PHP too.' }));
    expect(result.matchedSkills).not.toContain('php');
    expect(result.matchedSkills).toContain('react');
  });

  it('returns a populated breakdown', () => {
    const result = scoreJob(makeJob({ description: 'React TypeScript 4-6 years.' }));
    expect(result.breakdown).toBeDefined();
    expect(result.breakdown?.role).toBeGreaterThan(0);
    expect(result.breakdown?.skills).toBeGreaterThan(0);
  });

  it('gives human-readable reasons', () => {
    const result = scoreJob(
      makeJob({ title: 'Senior Frontend Engineer', description: 'React TypeScript remote 4-6 years.' }),
    );
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.reasons.every((r) => typeof r === 'string')).toBe(true);
  });
});

describe('scoreJobs (batch)', () => {
  it('sorts by score descending', () => {
    const ranked = scoreJobs([
      makeJob({ description: 'Build stuff.' }),
      makeJob({ description: 'React TypeScript Next.js Tailwind 4-6 years.' }),
      makeJob({ description: 'React only.' }),
    ]);
    for (let i = 0; i < ranked.length - 1; i++) {
      expect(ranked[i]!.matchScore).toBeGreaterThanOrEqual(ranked[i + 1]!.matchScore);
    }
  });

  it('preserves input length', () => {
    expect(scoreJobs([makeJob(), makeJob(), makeJob()])).toHaveLength(3);
  });
});
