import { describe, it, expect } from 'vitest';
import { scoreJob, scoreJobs, frontendSignalStrength } from '../src/ranking/jobRanker.js';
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
    const india = scoreJob(makeJob({ location: 'Gurgaon, India', description: jd }));  // NCR
    const foreign = scoreJob(makeJob({ location: 'Berlin, Germany', description: jd }));
    expect(india.score).toBeGreaterThan(foreign.score);
  });

  it('treats structured locationRestrictions as authoritative', () => {
    const job = makeJob({ location: 'Remote', locationRestrictions: ['India'] });
    expect(job.locationClass).toBe('remote-open');
  });

  it('ranks an NCR role above an equivalent role in another Indian city', () => {
    const jd = 'React and TypeScript, 4-5 years of experience.';
    const ncr = scoreJob(makeJob({ location: 'Gurgaon, Haryana', description: jd }));
    const other = scoreJob(makeJob({ location: 'Bengaluru, Karnataka', description: jd }));
    expect(ncr.score).toBeGreaterThan(other.score);
  });

  it('still ranks a non-NCR Indian role above a US-only remote one', () => {
    const jd = 'React and TypeScript, 4-5 years of experience.';
    const other = scoreJob(makeJob({ location: 'Bengaluru, Karnataka', description: jd }));
    const usOnly = scoreJob(makeJob({ location: 'Remote - United States', description: jd }));
    expect(other.score).toBeGreaterThan(usOnly.score);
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

// ── Framework mismatch ────────────────────────────────────────────────────────

describe('scoreJob — off-stack frameworks', () => {
  it('scores an Angular role below an equivalent React role', () => {
    // React is the core stack; Angular is not on the résumé at all. These used
    // to be indistinguishable — both were tier-1 titles worth full role marks.
    const jd = 'Build our web application. 4 years of experience.';
    const react = scoreJob(makeJob({ title: 'Senior React Engineer', description: jd }));
    const angular = scoreJob(makeJob({ title: 'Senior Angular Developer', description: jd }));
    expect(angular.score).toBeLessThan(react.score);
  });

  it('penalises every off-stack framework equally', () => {
    // Angular briefly carried a lighter penalty than Vue/Svelte, justified by a
    // "Familiar: Angular" line on the résumé. That claim is gone, so the three
    // are now off-stack on identical terms.
    const jd = 'Build our web application. 4 years of experience.';
    const angular = scoreJob(makeJob({ title: 'Angular Developer', description: jd }));
    const vue = scoreJob(makeJob({ title: 'Vue.js Developer', description: jd }));
    const svelte = scoreJob(makeJob({ title: 'Svelte Developer', description: jd }));
    expect(vue.breakdown!.penalty).toBe(angular.breakdown!.penalty);
    expect(svelte.breakdown!.penalty).toBe(angular.breakdown!.penalty);
  });

  it('gives an Angular JD no skill credit', () => {
    // Angular used to appear in RESUME_SKILLS, so an Angular posting earned a
    // skill point while its title was simultaneously being penalised.
    const result = scoreJob(
      makeJob({ title: 'Frontend Engineer', description: 'Angular, RxJS and TypeScript.' }),
    );
    expect(result.matchedSkills).not.toContain('angular');
  });

  it('explains the mismatch in the reasons', () => {
    const result = scoreJob(makeJob({ title: 'Vue.js Engineer', description: 'Vue and TypeScript.' }));
    expect(result.reasons.some((r) => /off-stack framework/i.test(r))).toBe(true);
  });

  it('does not penalise a React role that merely mentions Vue in the body', () => {
    // The penalty is title-scoped, so "React (Vue experience a plus)" in the
    // description must not cost anything.
    const jd = 'React and TypeScript. Vue experience is a plus. 4 years.';
    const withVue = scoreJob(makeJob({ title: 'Frontend Engineer', description: jd }));
    const without = scoreJob(
      makeJob({ title: 'Frontend Engineer', description: 'React and TypeScript. 4 years.' }),
    );
    expect(withVue.breakdown?.penalty).toBe(without.breakdown?.penalty);
  });
});

// ── Testing is no longer scored ───────────────────────────────────────────────

describe('scoreJob — testing requirements are not scored', () => {
  it('awards no skill points for test tooling', () => {
    const result = scoreJob(
      makeJob({
        description: 'React and TypeScript. Jest, Testing Library, Playwright, Cypress, Vitest.',
      }),
    );
    for (const term of ['jest', 'vitest', 'testing library', 'playwright']) {
      expect(result.matchedSkills, term).not.toContain(term);
    }
  });

  it('does not rank a test-heavy JD above an equivalent one without it', () => {
    // A posting that demands ownership of a test suite is not a better match
    // for this résumé, so it must not outscore the same role without it.
    const base = 'React, TypeScript and Next.js. 4 years of experience.';
    const plain = scoreJob(makeJob({ description: base }));
    const testy = scoreJob(
      makeJob({ description: `${base} You will own our Jest and Playwright suites.` }),
    );
    expect(testy.breakdown!.skills).toBe(plain.breakdown!.skills);
  });
});

// ── Domain affinity ───────────────────────────────────────────────────────────

describe('scoreJob — domain affinity', () => {
  const BASE = 'React and TypeScript, 4 years of experience.';

  it('rewards a domain the résumé has shipped in', () => {
    const generic = scoreJob(makeJob({ description: BASE }));
    const onProfile = scoreJob(
      makeJob({
        description: `${BASE} You will own our B2B supply chain procurement platform.`,
      }),
    );
    expect(onProfile.score).toBeGreaterThan(generic.score);
    expect(onProfile.breakdown?.domain).toBeGreaterThan(0);
    expect(generic.breakdown?.domain).toBe(0);
  });

  it('recognises internal tools and dashboards', () => {
    const result = scoreJob(
      makeJob({ description: `${BASE} Build internal tools: admin panel, CRM and dashboard.` }),
    );
    expect(result.reasons.some((r) => /internal tools/i.test(r))).toBe(true);
  });

  it('recognises fintech and trading', () => {
    const result = scoreJob(
      makeJob({ description: `${BASE} Our trading platform handles derivatives and market data.` }),
    );
    expect(result.breakdown?.domain).toBeGreaterThan(0);
    expect(result.reasons.some((r) => /fintech trading/i.test(r))).toBe(true);
  });

  it('scales a single incidental mention below a genuine domain match', () => {
    const oneHit = scoreJob(makeJob({ description: `${BASE} We serve healthcare clients.` }));
    const realMatch = scoreJob(
      makeJob({
        description: `${BASE} A healthcare product for patient records and clinical workflows.`,
      }),
    );
    expect(realMatch.breakdown!.domain).toBeGreaterThan(oneHit.breakdown!.domain);
  });

  it('caps the domain component at its weight', () => {
    const result = scoreJob(
      makeJob({
        description:
          `${BASE} A B2B supply chain procurement logistics ERP inventory warehouse ` +
          'commerce distribution platform with dashboards and a CRM.',
      }),
    );
    expect(result.breakdown!.domain).toBeLessThanOrEqual(8);
  });
});

// ── Weighted frontend evidence ────────────────────────────────────────────────

describe('frontendSignalStrength', () => {
  it('weighs a strong marker above a weak one', () => {
    // "react" proves frontend work; "rest api" appears in backend postings too.
    expect(frontendSignalStrength('we use react')).toBe(1);
    expect(frontendSignalStrength('we expose a rest api')).toBe(0.5);
  });

  it('separates a real frontend JD from a backend JD with weak vocabulary', () => {
    const frontend = frontendSignalStrength('react redux design system next.js tailwind');
    const backend = frontendSignalStrength('rest api browser graphql web application');
    expect(frontend).toBeGreaterThan(backend);
  });

  it('counts distinct markers, not repetitions', () => {
    expect(frontendSignalStrength('react react react')).toBe(1);
  });
});

// ── Penalty clamp ─────────────────────────────────────────────────────────────

describe('scoreJob — penalty clamp', () => {
  it('never lets penalties run past the configured floor', () => {
    const result = scoreJob(
      makeJob({
        title: 'Backend Vue Mobile Engineer',
        description: 'PHP WordPress jQuery Salesforce SharePoint .NET AngularJS legacy stack.',
      }),
    );
    expect(result.breakdown!.penalty).toBeGreaterThanOrEqual(-20);
    expect(result.score).toBeGreaterThanOrEqual(0);
  });
});
