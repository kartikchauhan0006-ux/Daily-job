import { describe, it, expect } from 'vitest';
import { generateJobId, normalizeTitle, normalizeCompany, collapseDuplicates } from '../src/utils/deduplicate.js';
import { normalizeJob } from '../src/normalize/normalizeJob.js';
import type { Job } from '../src/types.js';

function makeJob(overrides: Partial<Job> = {}) {
  return normalizeJob({
    id: '',
    title: 'Frontend Engineer',
    company: 'Stripe',
    location: 'Remote',
    description: 'React and TypeScript.',
    url: 'https://example.com/a',
    source: 'greenhouse',
    ...overrides,
  });
}

describe('generateJobId', () => {
  it('is stable for identical inputs', () => {
    expect(generateJobId('stripe', 'Frontend Engineer')).toBe(generateJobId('stripe', 'Frontend Engineer'));
  });

  it('differs when the title differs', () => {
    expect(generateJobId('stripe', 'Frontend Engineer')).not.toBe(generateJobId('stripe', 'Backend Engineer'));
  });

  it('differs when the company differs', () => {
    expect(generateJobId('stripe', 'Frontend Engineer')).not.toBe(generateJobId('notion', 'Frontend Engineer'));
  });

  it('is source-independent — the same role from two boards shares an ID', () => {
    // The old ID included source and URL, so cross-source duplicates never
    // collapsed: 3,514 live postings produced 3,514 distinct IDs.
    expect(generateJobId('Stripe', 'Frontend Engineer')).toBe(generateJobId('stripe', 'frontend engineer'));
  });

  it('returns 40 lowercase hex characters', () => {
    expect(generateJobId('co', 'Title')).toMatch(/^[a-f0-9]{40}$/);
  });
});

describe('normalizeTitle', () => {
  it('strips employment and location markers', () => {
    expect(normalizeTitle('React Developer (Remote)')).toBe(normalizeTitle('React Developer'));
    expect(normalizeTitle('Frontend Dev (Contract)')).toBe(normalizeTitle('Frontend Dev'));
    expect(normalizeTitle('Frontend Engineer - Hybrid')).toBe(normalizeTitle('Frontend Engineer'));
  });

  it('strips requisition codes', () => {
    expect(normalizeTitle('Frontend Engineer (Req #12345)')).toBe(normalizeTitle('Frontend Engineer'));
    expect(normalizeTitle('Frontend Engineer [JR-1234]')).toBe(normalizeTitle('Frontend Engineer'));
  });

  it('strips trailing region qualifiers', () => {
    expect(normalizeTitle('Frontend Engineer - India')).toBe(normalizeTitle('Frontend Engineer'));
  });

  it('keeps level suffixes, which denote genuinely different roles', () => {
    expect(normalizeTitle('Software Engineer II')).not.toBe(normalizeTitle('Software Engineer III'));
  });
});

describe('normalizeCompany', () => {
  it('strips legal suffixes', () => {
    expect(normalizeCompany('Razorpay Software Private Limited')).toBe(normalizeCompany('Razorpay'));
    expect(normalizeCompany('Acme Inc.')).toBe(normalizeCompany('acme'));
  });
});

describe('collapseDuplicates', () => {
  it('collapses the same role found on two different sources', () => {
    const jobs = [
      makeJob({ source: 'greenhouse', url: 'https://boards.greenhouse.io/stripe/1' }),
      makeJob({ source: 'himalayas', url: 'https://himalayas.app/stripe/1' }),
    ];
    expect(collapseDuplicates(jobs)).toHaveLength(1);
  });

  it('keeps the record with the richer description', () => {
    const thin = makeJob({ description: 'React.' });
    const rich = makeJob({ description: 'React and TypeScript and a great deal more detail here.' });
    const [kept] = collapseDuplicates([thin, rich]);
    expect(kept?.text.length).toBe(rich.text.length);
  });

  it('does not collapse genuinely different roles', () => {
    const jobs = [
      makeJob({ title: 'Frontend Engineer' }),
      makeJob({ title: 'Senior Frontend Engineer' }),
      makeJob({ title: 'Frontend Engineer', company: 'Notion' }),
    ];
    expect(collapseDuplicates(jobs)).toHaveLength(3);
  });
});
