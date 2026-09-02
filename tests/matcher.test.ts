import { describe, it, expect } from 'vitest';
import { AIMatcher, parseRelevance } from '../src/matching/aiMatcher.js';
import { DeterministicMatcher } from '../src/matching/deterministicMatcher.js';
import { deterministicComponents, scoreJob } from '../src/ranking/jobRanker.js';
import { normalizeJob } from '../src/normalize/normalizeJob.js';
import { WEIGHTS, AI_JUDGED_WEIGHT } from '../src/config/profile.js';
import type { Job, NormalizedJob } from '../src/types.js';

function makeJob(overrides: Partial<Job> = {}): NormalizedJob {
  return normalizeJob({
    id: 'test-id',
    title: 'Frontend Engineer',
    company: 'TestCo',
    location: 'Gurgaon, India',
    description: 'React and TypeScript, 4 years of experience.',
    url: 'https://example.com',
    source: 'test',
    ...overrides,
  });
}

// ── The model's JSON is the one untrusted input in the pipeline ───────────────

describe('parseRelevance', () => {
  it('parses a well-formed response', () => {
    const out = parseRelevance(
      JSON.stringify({ relevance: 82, matchedSkills: ['react'], reasons: ['core stack'] }),
    );
    expect(out).toEqual({ relevance: 82, matchedSkills: ['react'], reasons: ['core stack'] });
  });

  it('accepts the legacy "score" key the model sometimes still returns', () => {
    expect(parseRelevance(JSON.stringify({ score: 70 })).relevance).toBe(70);
  });

  it('clamps out-of-range numbers', () => {
    expect(parseRelevance(JSON.stringify({ relevance: 250 })).relevance).toBe(100);
    expect(parseRelevance(JSON.stringify({ relevance: -40 })).relevance).toBe(0);
  });

  it('rounds fractional scores', () => {
    expect(parseRelevance(JSON.stringify({ relevance: 61.7 })).relevance).toBe(62);
  });

  it('survives missing, wrong-typed and non-finite fields', () => {
    expect(parseRelevance('{}')).toEqual({ relevance: 0, matchedSkills: [], reasons: [] });
    expect(parseRelevance(JSON.stringify({ relevance: 'high' })).relevance).toBe(0);
    expect(parseRelevance(JSON.stringify({ relevance: null })).relevance).toBe(0);
    expect(
      parseRelevance(JSON.stringify({ relevance: 50, matchedSkills: 'react', reasons: 42 })),
    ).toEqual({ relevance: 50, matchedSkills: [], reasons: [] });
  });

  it('drops non-string entries from the arrays', () => {
    const out = parseRelevance(
      JSON.stringify({ relevance: 50, matchedSkills: ['react', 7, null], reasons: [{}, 'ok'] }),
    );
    expect(out.matchedSkills).toEqual(['react']);
    expect(out.reasons).toEqual(['ok']);
  });
});

// ── Hybrid scoring: the LLM must not be able to overrule the hard rules ──────

describe('deterministicComponents', () => {
  it('agrees with the full scorer on the components it owns', () => {
    const job = makeJob();
    const full = scoreJob(job);
    const det = deterministicComponents(job);
    expect(det.seniority).toBeCloseTo(full.breakdown!.seniority, 6);
    expect(det.location).toBeCloseTo(full.breakdown!.location, 6);
    expect(det.recency).toBeCloseTo(full.breakdown!.recency, 6);
    expect(det.penalty).toBeCloseTo(full.breakdown!.penalty, 6);
  });

  it('still distinguishes NCR from a US-only remote posting', () => {
    const ncr = deterministicComponents(makeJob({ location: 'Gurgaon, India' }));
    const us = deterministicComponents(makeJob({ location: 'Remote - United States' }));
    expect(ncr.location).toBeGreaterThan(us.location);
  });

  it('keeps the adjacency and framework penalties', () => {
    expect(deterministicComponents(makeJob({ title: 'React Native Engineer' })).penalty)
      .toBeLessThan(0);
    expect(deterministicComponents(makeJob({ title: 'Vue.js Engineer' })).penalty).toBeLessThan(0);
  });
});

describe('AIMatcher — hybrid composition', () => {
  /**
   * Exercises `match()` without a network call by stubbing the private
   * OpenAI hop. This is the regression that matters: the old AIMatcher
   * replaced the WHOLE score with the model's number, which silently
   * discarded every India-eligibility and experience-band rule in
   * `profile.ts` the moment OPENAI_API_KEY was set.
   */
  function stubbed(relevance: number): AIMatcher {
    const matcher = new AIMatcher();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (matcher as any).callOpenAI = async () => ({
      relevance,
      matchedSkills: ['react', 'typescript'],
      reasons: ['core stack match'],
    });
    return matcher;
  }

  it('caps the model at the role+skills+domain weights', async () => {
    const perfect = await stubbed(100).match(makeJob());
    const b = perfect.breakdown!;
    expect(b.role + b.skills + b.domain).toBeCloseTo(AI_JUDGED_WEIGHT, 6);
    expect(b.role).toBeCloseTo(WEIGHTS.role, 6);
  });

  it('keeps location deterministic even when the model is maximally positive', async () => {
    const ncr = await stubbed(100).match(makeJob({ location: 'Gurgaon, India' }));
    const usOnly = await stubbed(100).match(makeJob({ location: 'Remote - United States' }));
    expect(ncr.breakdown!.location).toBeGreaterThan(usOnly.breakdown!.location);
    expect(ncr.score).toBeGreaterThan(usOnly.score);
  });

  it('cannot lift an out-of-band posting to the top on relevance alone', async () => {
    const inBand = await stubbed(60).match(
      makeJob({ description: 'React and TypeScript, 4 years of experience.' }),
    );
    const outOfBand = await stubbed(100).match(
      makeJob({
        title: 'Staff-adjacent Frontend Engineer',
        description: 'React and TypeScript, 12 years of experience required.',
      }),
    );
    // The model loves the out-of-band job, but seniority is not its call.
    expect(outOfBand.breakdown!.seniority).toBeLessThan(inBand.breakdown!.seniority);
  });

  it('always returns a populated breakdown (the old matcher returned none)', async () => {
    const result = await stubbed(75).match(makeJob());
    expect(result.breakdown).toBeDefined();
    for (const key of ['role', 'skills', 'seniority', 'location', 'domain', 'recency', 'penalty']) {
      expect(result.breakdown, key).toHaveProperty(key);
    }
  });

  it('merges the model reasons with the deterministic ones', async () => {
    const result = await stubbed(75).match(makeJob());
    expect(result.reasons).toContain('core stack match');
    expect(result.reasons.some((r) => /NCR/.test(r))).toBe(true);
  });

  it('stays within 0-100', async () => {
    for (const rel of [0, 50, 100]) {
      const result = await stubbed(rel).match(makeJob({ location: 'Gurgaon, India' }));
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(100);
    }
  });

  it('falls back to the deterministic matcher when the API call throws', async () => {
    const matcher = new AIMatcher();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (matcher as any).callOpenAI = async () => {
      throw new Error('429 rate limited');
    };
    const job = makeJob();
    const result = await matcher.match(job);
    const expected = await new DeterministicMatcher().match(job);
    expect(result.score).toBe(expected.score);
  });
});
