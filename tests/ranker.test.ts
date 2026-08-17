import { describe, it, expect } from 'vitest';
import { scoreJob, scoreJobs } from '../src/ranking/jobRanker.js';
import type { Job } from '../src/types.js';

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'test-id',
    title: 'Frontend Engineer',
    company: 'TestCo',
    location: 'Remote',
    description: '',
    url: 'https://example.com',
    source: 'greenhouse',
    ...overrides,
  };
}

// ── Score bounds ──────────────────────────────────────────────────────────────

describe('scoreJob — bounds', () => {
  it('score is never negative', () => {
    const job = makeJob({ description: 'PHP jQuery Ruby on Rails backend' });
    expect(scoreJob(job).score).toBeGreaterThanOrEqual(0);
  });

  it('score is never greater than 100', () => {
    const job = makeJob({
      title: 'Mid-level React Engineer',
      location: 'Remote',
      description:
        'React TypeScript Next.js GraphQL Testing Library Jest Storybook Vitest ' +
        'Tailwind Redux Zustand accessibility WCAG remote 3-5 years experience ' +
        'css-in-js styled-components webpack vite ci/cd performance',
    });
    expect(scoreJob(job).score).toBeLessThanOrEqual(100);
  });
});

// ── Comparative scoring ───────────────────────────────────────────────────────

describe('scoreJob — relative scoring', () => {
  it('React + TypeScript + Next.js scores higher than JavaScript-only', () => {
    const highScore = makeJob({
      description: 'Build with React TypeScript Next.js every day.',
    });
    const lowScore = makeJob({
      description: 'Write JavaScript for our website.',
    });
    expect(scoreJob(highScore).score).toBeGreaterThan(scoreJob(lowScore).score);
  });

  it('remote job scores higher than on-site-only job', () => {
    const remote = makeJob({ description: 'React developer. 100% remote position.' });
    const onsite = makeJob({ description: 'React developer. On-site only. No remote work.' });
    expect(scoreJob(remote).score).toBeGreaterThan(scoreJob(onsite).score);
  });

  it('job with sweet-spot experience range scores higher than one without', () => {
    const withExp = makeJob({
      description: 'React developer with 3-5 years of experience.',
    });
    const withoutExp = makeJob({
      description: 'React developer needed.',
    });
    expect(scoreJob(withExp).score).toBeGreaterThan(scoreJob(withoutExp).score);
  });
});

// ── Skill matching ────────────────────────────────────────────────────────────

describe('scoreJob — matchedSkills', () => {
  it('includes react in matchedSkills when mentioned', () => {
    const job = makeJob({ description: 'React and TypeScript experience required.' });
    const result = scoreJob(job);
    expect(result.matchedSkills).toContain('react');
    expect(result.matchedSkills).toContain('typescript');
  });

  it('does not include negative-point keywords in matchedSkills', () => {
    const job = makeJob({ description: 'React developer. Some PHP experience is nice.' });
    const result = scoreJob(job);
    expect(result.matchedSkills).not.toContain('php');
    expect(result.matchedSkills).toContain('react');
  });

  it('returns empty matchedSkills array when no keywords match', () => {
    const job = makeJob({ description: 'A wonderful opportunity awaits.' });
    const result = scoreJob(job);
    expect(result.matchedSkills).toHaveLength(0);
  });
});

// ── Reasons ───────────────────────────────────────────────────────────────────

describe('scoreJob — reasons', () => {
  it('populates reasons array with human-readable strings', () => {
    const job = makeJob({
      title: 'Senior Frontend Engineer',
      description: 'React TypeScript remote 4-6 years.',
    });
    const result = scoreJob(job);
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.reasons.every((r) => typeof r === 'string')).toBe(true);
  });
});

// ── scoreJobs batch ───────────────────────────────────────────────────────────

describe('scoreJobs (batch)', () => {
  it('returns jobs sorted by score descending', () => {
    const jobs: Job[] = [
      makeJob({ description: 'React TypeScript Next.js remote 3-5 years.' }),
      makeJob({ description: 'Build stuff.' }),
      makeJob({ description: 'React and some TypeScript.' }),
    ];
    const ranked = scoreJobs(jobs);
    for (let i = 0; i < ranked.length - 1; i++) {
      const current = ranked[i];
      const next = ranked[i + 1];
      if (current !== undefined && next !== undefined) {
        expect(current.matchScore).toBeGreaterThanOrEqual(next.matchScore);
      }
    }
  });

  it('returns same number of jobs as input', () => {
    const jobs: Job[] = [makeJob(), makeJob(), makeJob()];
    expect(scoreJobs(jobs)).toHaveLength(3);
  });
});
