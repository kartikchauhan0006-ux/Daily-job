import { describe, it, expect } from 'vitest';
import {
  WEIGHTS,
  AI_JUDGED_WEIGHT,
  SKILLS,
  SKILL_PENALTIES,
  DOMAIN_AFFINITY,
  FRAMEWORK_MISMATCH,
  TARGET_MIN_YOE,
  TARGET_MAX_YOE,
  YOE_CEILING,
  FRONTEND_STRONG,
  FRONTEND_WEAK,
  TITLE_TIER1,
  TITLE_TIER2,
  REJECT_NON_IC,
  REJECT_SENIORITY,
  REJECT_NON_ENGINEERING,
  REJECT_DOMAIN_HARD,
} from '../src/config/profile.js';
import { RESUME_SKILLS, currentYoe, CAREER_START, resumeSummary } from '../src/config/resume.js';
import { filterJob, titleIsPlausible } from '../src/filters/jobFilter.js';
import { normalizeJob } from '../src/normalize/normalizeJob.js';
import { matchesAny } from '../src/utils/text.js';
import type { Job } from '../src/types.js';

// ── Structural invariants ─────────────────────────────────────────────────────

describe('WEIGHTS', () => {
  it('sums to exactly 100', () => {
    const total = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
  });

  it('leaves the AI matcher a strict subset of the total', () => {
    expect(AI_JUDGED_WEIGHT).toBe(WEIGHTS.role + WEIGHTS.skills + WEIGHTS.domain);
    expect(AI_JUDGED_WEIGHT).toBeLessThan(100);
  });
});

describe('experience band', () => {
  it('sets the ceiling one year of slack above the target maximum', () => {
    expect(TARGET_MIN_YOE).toBeLessThan(TARGET_MAX_YOE);
    expect(YOE_CEILING).toBe(6);
  });
});

describe('SKILLS', () => {
  it('is derived from the résumé, one entry per claim', () => {
    expect(SKILLS).toHaveLength(RESUME_SKILLS.length);
    expect(SKILLS.map((s) => s.term)).toEqual(RESUME_SKILLS.map((s) => s.term));
  });

  it('contains no duplicate terms', () => {
    const terms = SKILLS.map((s) => s.term);
    expect(new Set(terms).size).toBe(terms.length);
  });

  it('awards only positive points (penalties live in SKILL_PENALTIES)', () => {
    for (const s of SKILLS) expect(s.points, s.term).toBeGreaterThan(0);
    for (const s of SKILL_PENALTIES) expect(s.points, s.term).toBeLessThan(0);
  });

  it('drops the "ts" alias that matched any bare "ts" token', () => {
    const ts = SKILLS.find((s) => s.term === 'typescript');
    expect(ts?.aliases ?? []).not.toContain('ts');
  });

  it('scores no skill the résumé does not claim', () => {
    const terms = SKILLS.map((s) => s.term);
    // Testing tooling was removed: the résumé cannot lead on it, so a posting
    // demanding a test suite should not score better for saying so.
    for (const gone of ['jest', 'vitest', 'testing library', 'playwright', 'cypress']) {
      expect(terms, gone).not.toContain(gone);
    }
    // Angular was removed too — it is penalised as an off-stack framework, so
    // also awarding it skill points was self-contradictory.
    expect(terms).not.toContain('angular');
    for (const s of SKILLS) {
      expect(s.aliases ?? [], s.term).not.toContain('cypress');
    }
  });

  it('penalises all off-stack frameworks identically', () => {
    const points = new Set(FRAMEWORK_MISMATCH.map((f) => f.points));
    expect(points.size).toBe(1);
  });

  it('covers the technologies the résumé actually names', () => {
    const terms = SKILLS.map((s) => s.term);
    for (const expected of [
      'rtk query', 'redux-saga', 'strapi', 'websocket', 'seo', 'rbac',
      'express', 'structured data', 'data visualization', 'payment gateway',
      'custom hooks', 'babel', 'spring boot', 'java',
    ]) {
      expect(terms, expected).toContain(expected);
    }
  });
});

describe('DOMAIN_AFFINITY', () => {
  it('keeps affinities normalised to 0-1 and evidence attached', () => {
    for (const d of DOMAIN_AFFINITY) {
      expect(d.affinity, d.key).toBeGreaterThan(0);
      expect(d.affinity, d.key).toBeLessThanOrEqual(1);
      expect(d.terms.length, d.key).toBeGreaterThan(0);
      expect(d.evidence, d.key).toBeTruthy();
    }
  });
});

describe('frontend marker lists', () => {
  it('keeps strong and weak markers disjoint', () => {
    const strong = new Set(FRONTEND_STRONG);
    for (const w of FRONTEND_WEAK) expect(strong.has(w), w).toBe(false);
  });

  it('classifies backend-ambiguous vocabulary as weak, not strong', () => {
    // These are the terms that let a Go/Kafka posting clear the old gate.
    for (const term of ['rest api', 'browser', 'graphql', 'web application']) {
      expect(FRONTEND_WEAK, term).toContain(term);
      expect(FRONTEND_STRONG, term).not.toContain(term);
    }
  });
});

// ── Framework tiers ───────────────────────────────────────────────────────────

describe('title tiers', () => {
  it('reserves tier 1 for the résumé\'s own stack', () => {
    for (const title of ['frontend engineer', 'react developer', 'next.js engineer', 'ui engineer']) {
      expect(matchesAny(title, TITLE_TIER1), title).toBeDefined();
    }
  });

  it('demotes off-stack frameworks out of tier 1', () => {
    // The résumé names no SPA framework other than React, so these must not
    // collect full role marks on the title alone.
    for (const title of ['vue.js engineer', 'angular developer', 'svelte engineer']) {
      expect(matchesAny(title, TITLE_TIER1), title).toBeUndefined();
      expect(matchesAny(title, TITLE_TIER2), title).toBeDefined();
    }
  });
});

// ── titleIsPlausible must stay a subset of filterJob ──────────────────────────

const FRONTEND_JD =
  'Build our web application with React, TypeScript, Next.js, Redux, Tailwind ' +
  'and a shared design system. 4 years of experience required.';

function job(title: string, overrides: Partial<Job> = {}) {
  return normalizeJob({
    id: '',
    title,
    company: 'TestCo',
    location: 'Gurgaon, India',
    description: FRONTEND_JD,
    url: 'https://example.com',
    source: 'test',
    ...overrides,
  });
}

describe('titleIsPlausible is a strict subset of filterJob', () => {
  /**
   * The SmartRecruiters source screens titles with `titleIsPlausible` before
   * spending a detail request per posting. If it ever rejects something the
   * full filter would have kept, those jobs are lost silently and invisibly —
   * they never reach a rejection bucket. This test is the guard.
   */
  it('never rejects a title that the full filter accepts', () => {
    const titles = [
      // Should pass both
      'Frontend Engineer', 'Senior Frontend Engineer', 'React Developer',
      'Software Engineer', 'Full Stack Engineer', 'Product Engineer',
      'UI Engineer', 'Web Developer', 'Member of Technical Staff',
      'Software Engineer II', 'SDE 2', 'Engineer III', 'Design Engineer',
      'Vue.js Engineer', 'Angular Developer', 'Lead Frontend Engineer',
      // Should be rejected by both
      'Engineering Manager', 'Director of Engineering', 'Head of Frontend',
      'Junior Frontend Developer', 'Frontend Intern', 'Staff Frontend Engineer',
      'Principal Engineer', 'Frontend Architect', 'Software Engineer I',
      'SDE-1', 'Technical Recruiter', 'Product Manager', 'Product Designer',
      'Senior Backend Engineer', 'Data Engineer', 'DevOps Engineer',
      'iOS Engineer', 'QA Engineer', 'Software Engineer - C++',
    ];

    for (const title of titles) {
      const full = filterJob(job(title)).passed;
      if (full) {
        expect(titleIsPlausible(title), `"${title}" passes filterJob but not titleIsPlausible`).toBe(
          true,
        );
      }
    }
  });

  it('uses exactly the title-only reject lists', () => {
    // A title rejected by titleIsPlausible must match one of the four
    // title-only lists — otherwise the two have drifted apart.
    const rejected = ['Engineering Manager', 'Software Engineer I', 'Data Engineer'];
    for (const title of rejected) {
      const t = title.toLowerCase();
      const hit =
        matchesAny(t, REJECT_NON_IC) ??
        matchesAny(t, REJECT_SENIORITY) ??
        matchesAny(t, REJECT_NON_ENGINEERING) ??
        matchesAny(t, REJECT_DOMAIN_HARD);
      expect(hit, title).toBeDefined();
      expect(titleIsPlausible(title), title).toBe(false);
    }
  });
});

// ── Résumé facts ──────────────────────────────────────────────────────────────

describe('resume.ts', () => {
  it('derives years of experience from the career start date', () => {
    // Fixed "now" so the assertion cannot rot.
    const twoYearsIn = new Date(CAREER_START.getTime() + 2 * 365.25 * 86_400_000);
    expect(currentYoe(twoYearsIn)).toBeCloseTo(2, 1);
  });

  it('never reports negative experience', () => {
    expect(currentYoe(new Date('2020-01-01'))).toBe(0);
  });

  it('builds a summary naming the stack, the base location and the exclusions', () => {
    const summary = resumeSummary(new Date('2026-09-02'));
    expect(summary).toContain('react');
    expect(summary).toContain('Gurgaon');
    expect(summary).toMatch(/Not a fit/);
    expect(summary).toContain('3.6 years');
  });
});
