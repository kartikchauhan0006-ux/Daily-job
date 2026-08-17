import { describe, it, expect } from 'vitest';
import { generateJobId } from '../src/utils/deduplicate.js';

describe('generateJobId', () => {
  it('produces the same ID for identical inputs', () => {
    const id1 = generateJobId('greenhouse', 'stripe', 'Frontend Engineer', 'https://example.com/a');
    const id2 = generateJobId('greenhouse', 'stripe', 'Frontend Engineer', 'https://example.com/a');
    expect(id1).toBe(id2);
  });

  it('produces different IDs when titles differ', () => {
    const id1 = generateJobId('greenhouse', 'stripe', 'Frontend Engineer', 'https://example.com');
    const id2 = generateJobId('greenhouse', 'stripe', 'Backend Engineer', 'https://example.com');
    expect(id1).not.toBe(id2);
  });

  it('produces different IDs when companies differ', () => {
    const id1 = generateJobId('greenhouse', 'stripe', 'Frontend Engineer', 'https://example.com');
    const id2 = generateJobId('greenhouse', 'notion', 'Frontend Engineer', 'https://example.com');
    expect(id1).not.toBe(id2);
  });

  it('normalizes title casing', () => {
    const id1 = generateJobId('lever', 'acme', 'frontend engineer', 'https://example.com/job');
    const id2 = generateJobId('lever', 'acme', 'Frontend Engineer', 'https://example.com/job');
    const id3 = generateJobId('lever', 'acme', 'FRONTEND ENGINEER', 'https://example.com/job');
    expect(id1).toBe(id2);
    expect(id1).toBe(id3);
  });

  it('strips "(Remote)" suffix from title before hashing', () => {
    const id1 = generateJobId('ashby', 'co', 'React Developer (Remote)', 'https://example.com');
    const id2 = generateJobId('ashby', 'co', 'React Developer', 'https://example.com');
    expect(id1).toBe(id2);
  });

  it('strips "(Contract)" suffix from title', () => {
    const id1 = generateJobId('greenhouse', 'co', 'Frontend Dev (Contract)', 'https://example.com');
    const id2 = generateJobId('greenhouse', 'co', 'Frontend Dev', 'https://example.com');
    expect(id1).toBe(id2);
  });

  it('strips job codes like (Req #12345) from title', () => {
    const id1 = generateJobId('greenhouse', 'acme', 'Frontend Engineer (Req #12345)', 'https://example.com');
    const id2 = generateJobId('greenhouse', 'acme', 'Frontend Engineer', 'https://example.com');
    expect(id1).toBe(id2);
  });

  it('returns a 40-character lowercase hex string', () => {
    const id = generateJobId('remotive', 'company', 'Title', 'https://example.com');
    expect(id).toMatch(/^[a-f0-9]{40}$/);
  });

  it('different sources produce different IDs for otherwise identical jobs', () => {
    const id1 = generateJobId('greenhouse', 'stripe', 'Frontend Engineer', 'https://example.com');
    const id2 = generateJobId('lever', 'stripe', 'Frontend Engineer', 'https://example.com');
    expect(id1).not.toBe(id2);
  });
});
