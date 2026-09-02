import { describe, it, expect } from 'vitest';
import { normalizeJob, extractYoeRequirements, classifySeniority, classifyLocation } from '../src/normalize/normalizeJob.js';
import { stripHtml, hasWord, countDistinct } from '../src/utils/text.js';
import type { Job } from '../src/types.js';

describe('stripHtml', () => {
  it('removes tags and decodes entities', () => {
    expect(stripHtml('<p>React &amp; TypeScript</p>')).toBe('React & TypeScript');
  });

  it('drops script and style content', () => {
    expect(stripHtml('<script>var react = 1;</script><p>Hello</p>')).toBe('Hello');
  });

  it('removes attribute values so they cannot be keyword-matched', () => {
    expect(stripHtml('<div class="react-root" data-vite="1">Hi</div>').toLowerCase()).not.toContain('react');
  });
});

describe('hasWord', () => {
  it('matches whole words only', () => {
    expect(hasWord('we invite you', 'vite')).toBe(false);
    expect(hasWord('we use vite', 'vite')).toBe(true);
  });

  it('handles punctuated terms', () => {
    expect(hasWord('built with next.js today', 'next.js')).toBe(true);
    expect(hasWord('we write c++ daily', 'c++')).toBe(true);
  });

  it('does not match "ios" inside "studios"', () => {
    expect(hasWord('game studios', 'ios')).toBe(false);
  });
});

describe('countDistinct', () => {
  it('counts distinct terms, not occurrences', () => {
    expect(countDistinct('react react react', ['react', 'vue'])).toBe(1);
  });
});

describe('extractYoeRequirements', () => {
  it('extracts a range', () => {
    const out = extractYoeRequirements('requires 3-6 years of experience');
    expect(out[0]).toMatchObject({ min: 3, max: 6 });
  });

  it('extracts an open-ended minimum', () => {
    const out = extractYoeRequirements('you have 5+ years of experience');
    expect(out[0]?.min).toBe(5);
    expect(out[0]?.max).toBeUndefined();
  });

  it('extracts EVERY requirement, not just the first', () => {
    // The old code returned inside a while loop, so it saw only the first.
    const out = extractYoeRequirements(
      'Ideally 10+ years of experience, but 3-5 years of experience is acceptable.',
    );
    expect(out.length).toBeGreaterThan(1);
  });

  it('ignores year figures that are not requirements', () => {
    expect(extractYoeRequirements('our company was founded 12 years ago')).toHaveLength(0);
  });
});

describe('classifySeniority', () => {
  it('classifies the common bands', () => {
    expect(classifySeniority('senior frontend engineer', '')).toBe('senior');
    expect(classifySeniority('mid-level frontend engineer', '')).toBe('mid');
    expect(classifySeniority('junior frontend engineer', '')).toBe('junior');
    expect(classifySeniority('staff frontend engineer', '')).toBe('staff+');
    expect(classifySeniority('principal engineer', '')).toBe('staff+');
    expect(classifySeniority('frontend engineer', '')).toBe('unspecified');
  });

  it('does not read "Member of Technical Staff" as a Staff Engineer', () => {
    expect(classifySeniority('member of technical staff', '')).not.toBe('staff+');
  });
});

describe('classifyLocation', () => {
  it('separates the home metro from other Indian cities', () => {
    // The candidate is based in Gurgaon, so NCR needs no relocation and
    // Bengaluru does. A single flat `india` class could not express that.
    expect(classifyLocation('gurgaon', '')).toBe('india-preferred');
    expect(classifyLocation('noida, uttar pradesh', '')).toBe('india-preferred');
    expect(classifyLocation('new delhi, india', '')).toBe('india-preferred');
    expect(classifyLocation('bengaluru, india', '')).toBe('india-other');
    expect(classifyLocation('hyderabad, telangana, india', '')).toBe('india-other');
  });

  it('treats country-level India with no city as relocation-risk', () => {
    expect(classifyLocation('india', '')).toBe('india-other');
  });

  it('treats remote-from-India as remote-open, not relocation', () => {
    // "Remote — India" means work from anywhere in India, i.e. from NCR.
    expect(classifyLocation('remote, india', '')).toBe('remote-open');
  });

  it('keeps NCR preferred even when the posting is remote', () => {
    expect(classifyLocation('remote — gurugram, india', '')).toBe('india-preferred');
  });

  it('recovers an NCR office named only in the description', () => {
    expect(classifyLocation('san francisco, ca', 'our engineering hub is in gurgaon')).toBe(
      'india-preferred',
    );
  });

  it('distinguishes region-fenced remote from open remote', () => {
    expect(classifyLocation('remote - united states', '')).toBe('remote-restricted');
    expect(classifyLocation('remote - worldwide', '')).toBe('remote-open');
  });

  it('classifies a foreign office as on-site', () => {
    expect(classifyLocation('berlin, germany', '')).toBe('onsite-foreign');
  });

  it('falls back to unknown for empty locations', () => {
    expect(classifyLocation('', '')).toBe('unknown');
  });
});

describe('normalizeJob', () => {
  it('produces plain text and structured facts in one pass', () => {
    const raw: Job = {
      id: '',
      title: 'Senior Frontend Engineer',
      company: 'Acme',
      location: 'Bengaluru, India',
      description: '<p>React and TypeScript, 4-6 years of experience.</p>',
      url: 'https://example.com',
      source: 'test',
    };
    const job = normalizeJob(raw);
    expect(job.text).not.toContain('<p>');
    expect(job.locationClass).toBe('india-other');
    expect(job.seniority).toBe('senior');
    expect(job.yoe[0]).toMatchObject({ min: 4, max: 6 });
  });
});
