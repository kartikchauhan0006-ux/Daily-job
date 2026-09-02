import type { NormalizedJob, RankedJob, JobMatch, ScoreBreakdown, SeniorityBand, LocationClass } from '../types.js';
import { hasWord, countDistinct, matchesAny } from '../utils/text.js';
import {
  TITLE_TIER1,
  TITLE_TIER2,
  FRAMEWORK_MISMATCH,
  FRONTEND_STRONG,
  FRONTEND_WEAK,
  FRONTEND_MARKER_STRONG,
  FRONTEND_MARKER_WEAK,
  SKILLS,
  SKILL_SATURATION,
  SKILL_PENALTIES,
  DOMAIN_AFFINITY,
  ADJACENT_PENALTY,
  ADJACENT_PENALTY_POINTS,
  MAX_PENALTY,
  TARGET_MIN_YOE,
  TARGET_MAX_YOE,
  WEIGHTS,
} from '../config/profile.js';

/**
 * Relevance scorer — 0–100, six weighted components plus penalties.
 *
 * Replaces the previous additive keyword tally. The material differences:
 *
 *  - **Role fit is graded, not binary.** A tier-1 title ("Frontend Engineer")
 *    scores full marks outright. An ambiguous title ("Software Engineer",
 *    "Product Engineer") starts low and is promoted by frontend evidence in
 *    the description. This is what surfaces React roles whose titles never
 *    say "frontend".
 *
 *  - **Every match is word-boundary aware and runs on stripped text**, so
 *    "vite" no longer matches "invite" and HTML attributes no longer score.
 *
 *  - **Frontend evidence is weighted, not counted.** "react" and "design
 *    system" prove frontend work; "rest api" and "browser" appear in backend
 *    postings too and are worth half as much.
 *
 *  - **Domain affinity is scored.** A trading, B2B-ops or internal-tools
 *    product is one the résumé has shipped in, and now ranks above a generic
 *    posting with the same stack.
 */
export function scoreJob(job: NormalizedJob): JobMatch {
  const { titleLower, searchText } = job;
  const reasons: string[] = [];

  const frontendSignals = frontendSignalStrength(searchText);

  // ── 1. Role fit ────────────────────────────────────────────────────────────
  const { role, roleReason } = scoreRole(titleLower, frontendSignals);
  reasons.push(roleReason);

  // ── 2. Skills ──────────────────────────────────────────────────────────────
  const { skills, matchedSkills, penalty, penalisedTerms } = scoreSkills(searchText);
  if (matchedSkills.length > 0) {
    reasons.push(`Stack match: ${matchedSkills.slice(0, 8).join(', ')}`);
  }
  if (penalisedTerms.length > 0) {
    reasons.push(`Off-profile stack: ${penalisedTerms.join(', ')}`);
  }

  // ── 3. Seniority + experience fit ──────────────────────────────────────────
  const { seniority, seniorityReason } = scoreSeniority(job);
  if (seniorityReason) reasons.push(seniorityReason);

  // ── 4. Location eligibility ────────────────────────────────────────────────
  const { location, locationReason } = scoreLocation(job.locationClass);
  reasons.push(locationReason);

  // ── 5. Domain affinity ─────────────────────────────────────────────────────
  const { domain, domainReason } = scoreDomain(searchText);
  if (domainReason) reasons.push(domainReason);

  // ── 6. Recency ─────────────────────────────────────────────────────────────
  const { recency, recencyReason } = scoreRecency(job.postedAt);
  if (recencyReason) reasons.push(recencyReason);

  // ── Penalties ──────────────────────────────────────────────────────────────
  const { total: totalPenalty, notes } = scorePenalties(titleLower, penalty);
  reasons.push(...notes);

  const breakdown: ScoreBreakdown = {
    role,
    skills,
    seniority,
    location,
    domain,
    recency,
    penalty: totalPenalty,
  };
  const raw = role + skills + seniority + location + domain + recency + totalPenalty;
  const score = Math.max(0, Math.min(100, Math.round(raw)));

  return { score, matchedSkills, reasons, breakdown };
}

// ── Frontend evidence ─────────────────────────────────────────────────────────

/**
 * Weighted count of frontend evidence in the text: a strong marker is worth
 * 1.0, a weak one 0.5.
 *
 * The old version counted one flat list, so a Go services posting scored the
 * same two "frontend signals" for saying "REST API" and "browser" as a real
 * React posting did for saying "React" and "Redux".
 */
export function frontendSignalStrength(searchText: string): number {
  const strong = countDistinct(searchText, FRONTEND_STRONG);
  const weak = countDistinct(searchText, FRONTEND_WEAK);
  return strong + weak * 0.5;
}

// ── Role fit ──────────────────────────────────────────────────────────────────

function scoreRole(title: string, frontendSignals: number): { role: number; roleReason: string } {
  const max = WEIGHTS.role;

  if (matchesAny(title, TITLE_TIER1)) {
    return { role: max, roleReason: 'Title is an explicit frontend role' };
  }

  if (matchesAny(title, TITLE_TIER2)) {
    // Ambiguous title: 40% baseline, remainder earned by description evidence.
    const base = max * 0.4;
    const evidence = Math.min(1, frontendSignals / FRONTEND_MARKER_STRONG);
    const role = base + (max - base) * evidence;
    return {
      role,
      roleReason:
        frontendSignals >= FRONTEND_MARKER_STRONG
          ? `Generic title, but description is frontend-heavy (signal ${frontendSignals.toFixed(1)})`
          : `Generic title with limited frontend evidence (signal ${frontendSignals.toFixed(1)})`,
    };
  }

  // Tier 3: an unrecognised title can still qualify on overwhelming evidence.
  if (frontendSignals >= FRONTEND_MARKER_STRONG) {
    const evidence = Math.min(1, frontendSignals / (FRONTEND_MARKER_STRONG * 1.5));
    return {
      role: max * 0.5 * evidence,
      roleReason: `Unconventional title, frontend-heavy description (signal ${frontendSignals.toFixed(1)})`,
    };
  }

  return {
    role: frontendSignals >= FRONTEND_MARKER_WEAK ? max * 0.15 : 0,
    roleReason: `Weak role match (signal ${frontendSignals.toFixed(1)})`,
  };
}

// ── Skills ────────────────────────────────────────────────────────────────────

function scoreSkills(searchText: string): {
  skills: number;
  matchedSkills: string[];
  penalty: number;
  penalisedTerms: string[];
} {
  let earned = 0;
  const matchedSkills: string[] = [];

  for (const { term, points, aliases } of SKILLS) {
    const variants = [term, ...(aliases ?? [])];
    if (variants.some((v) => hasWord(searchText, v))) {
      earned += points;
      matchedSkills.push(term);
    }
  }

  // Normalise against a realistic ceiling rather than the theoretical maximum,
  // so a solid React/TypeScript/Next.js posting reaches full marks without
  // having to name all the tracked technologies.
  const skills = Math.min(WEIGHTS.skills, (earned / SKILL_SATURATION) * WEIGHTS.skills);

  let penalty = 0;
  const penalisedTerms: string[] = [];
  for (const { term, points, aliases } of SKILL_PENALTIES) {
    const variants = [term, ...(aliases ?? [])];
    if (variants.some((v) => hasWord(searchText, v))) {
      penalty += points;
      penalisedTerms.push(term);
    }
  }

  return { skills, matchedSkills, penalty, penalisedTerms };
}

// ── Penalties ─────────────────────────────────────────────────────────────────

/**
 * Off-profile stack penalties, adjacent-discipline penalties and framework
 * mismatch, clamped as a whole so a single bad posting cannot drive the score
 * negative on its own.
 */
function scorePenalties(title: string, stackPenalty: number): { total: number; notes: string[] } {
  const notes: string[] = [];
  let total = stackPenalty;

  // An adjacent-discipline title (React Native, mobile, backend) is a real but
  // secondary fit; deduct so it can still appear without displacing web roles.
  if (matchesAny(title, ADJACENT_PENALTY)) {
    total += ADJACENT_PENALTY_POINTS;
    notes.push('Adjacent discipline rather than core web frontend');
  }

  // A framework the résumé cannot claim. Still frontend work, so never
  // rejected — but it must not outrank an equivalent React posting.
  for (const { pattern, points, label } of FRAMEWORK_MISMATCH) {
    if (pattern.test(title)) {
      total += points;
      notes.push(`${label} rather than React — off-stack framework`);
      break;
    }
  }

  return { total: Math.max(MAX_PENALTY, total), notes };
}

// ── Seniority + experience ────────────────────────────────────────────────────

const SENIORITY_FIT: Record<SeniorityBand, number> = {
  mid: 1.0,
  senior: 0.9,
  unspecified: 0.7,
  lead: 0.5,
  'staff+': 0.15,
  junior: 0.15,
  intern: 0,
};

function scoreSeniority(job: NormalizedJob): { seniority: number; seniorityReason: string } {
  const max = WEIGHTS.seniority;
  const bandFit = SENIORITY_FIT[job.seniority];

  // Two thirds of the weight from the title band, one third from stated YOE.
  const bandPoints = max * (2 / 3) * bandFit;

  if (job.yoe.length === 0) {
    // No stated requirement — treat as neutral rather than penalising.
    return {
      seniority: bandPoints + max * (1 / 3) * 0.6,
      seniorityReason: `Seniority: ${job.seniority} (no stated YOE)`,
    };
  }

  const best = Math.max(...job.yoe.map((req) => yoeOverlap(req.min, req.max)));
  const yoePoints = max * (1 / 3) * best;
  const raws = job.yoe.map((r) => r.raw).slice(0, 2).join(', ');

  return {
    seniority: bandPoints + yoePoints,
    seniorityReason: `Seniority: ${job.seniority}; requires ${raws}`,
  };
}

/** 1.0 when the requirement sits inside the target band; decays as it drifts. */
function yoeOverlap(min: number, max: number | undefined): number {
  const hi = max ?? min + 4;
  const overlap = Math.min(TARGET_MAX_YOE, hi) - Math.max(TARGET_MIN_YOE, min);
  if (overlap >= 0) return 1;
  // No overlap — decay by distance from the band.
  const distance = min > TARGET_MAX_YOE ? min - TARGET_MAX_YOE : TARGET_MIN_YOE - hi;
  return Math.max(0, 1 - distance / 4);
}

// ── Location ──────────────────────────────────────────────────────────────────

/**
 * Fit per location class, for a candidate based in Gurgaon (Delhi NCR).
 *
 * The gap between `india-preferred` and `india-other` is the relocation cost:
 * both are applicable, but an NCR role should win a digest slot over an
 * otherwise identical Bengaluru one.
 */
const LOCATION_FIT: Record<LocationClass, { fit: number; label: string }> = {
  'india-preferred': { fit: 1.0, label: 'In Delhi NCR — no relocation' },
  'remote-open': { fit: 0.95, label: 'Remote, open to India' },
  'india-other': { fit: 0.8, label: 'In India, outside NCR — relocation' },
  'remote-unspecified': { fit: 0.6, label: 'Remote, region unspecified' },
  unknown: { fit: 0.45, label: 'Location unknown' },
  'remote-restricted': { fit: 0.15, label: 'Remote but fenced to another region' },
  'onsite-foreign': { fit: 0.05, label: 'On-site outside India' },
};

function scoreLocation(cls: LocationClass): { location: number; locationReason: string } {
  const { fit, label } = LOCATION_FIT[cls];
  return { location: WEIGHTS.location * fit, locationReason: label };
}

// ── Domain affinity ───────────────────────────────────────────────────────────

/**
 * Reward postings in an industry or product shape the résumé has real bullets
 * for — B2B/supply-chain ops, internal tools and dashboards, fintech/trading,
 * healthcare, edtech, content/SEO web.
 *
 * A single incidental term earns half the domain weight; two or more earn all
 * of it, scaled by how well that domain matches the résumé.
 */
function scoreDomain(searchText: string): { domain: number; domainReason: string } {
  let bestValue = 0;
  let bestKey = '';

  for (const { key, terms, affinity } of DOMAIN_AFFINITY) {
    const hits = countDistinct(searchText, terms);
    if (hits === 0) continue;
    const value = affinity * Math.min(1, hits / 2);
    if (value > bestValue) {
      bestValue = value;
      bestKey = key;
    }
  }

  if (bestValue === 0) {
    return { domain: 0, domainReason: '' };
  }

  return {
    domain: WEIGHTS.domain * bestValue,
    domainReason: `Domain experience: ${bestKey.replace(/-/g, ' ')}`,
  };
}

// ── Recency ───────────────────────────────────────────────────────────────────

function scoreRecency(postedAt: Date | undefined): { recency: number; recencyReason: string } {
  if (!postedAt || Number.isNaN(postedAt.getTime())) {
    return { recency: WEIGHTS.recency * 0.5, recencyReason: '' };
  }
  const days = (Date.now() - postedAt.getTime()) / (1000 * 60 * 60 * 24);
  if (days <= 2) return { recency: WEIGHTS.recency, recencyReason: 'Posted in the last 48h' };
  if (days <= 7) return { recency: WEIGHTS.recency * 0.8, recencyReason: 'Posted this week' };
  if (days <= 21) return { recency: WEIGHTS.recency * 0.5, recencyReason: '' };
  return { recency: 0, recencyReason: '' };
}

// ── Deterministic-only components ─────────────────────────────────────────────

/**
 * The components an LLM is *not* allowed to judge: seniority band, location
 * eligibility and recency, plus penalties.
 *
 * Exposed for `AIMatcher`, which previously replaced the entire score with a
 * model's opinion — discarding every India-eligibility and experience-band
 * rule in this file, and returning no breakdown at all.
 */
export function deterministicComponents(job: NormalizedJob): {
  seniority: number;
  location: number;
  recency: number;
  penalty: number;
  reasons: string[];
} {
  const { seniority, seniorityReason } = scoreSeniority(job);
  const { location, locationReason } = scoreLocation(job.locationClass);
  const { recency, recencyReason } = scoreRecency(job.postedAt);
  const { penalty: stackPenalty, penalisedTerms } = scoreSkills(job.searchText);
  const { total: penalty, notes } = scorePenalties(job.titleLower, stackPenalty);

  const reasons = [seniorityReason, locationReason, recencyReason, ...notes].filter(Boolean);
  if (penalisedTerms.length > 0) {
    reasons.push(`Off-profile stack: ${penalisedTerms.join(', ')}`);
  }

  return { seniority, location, recency, penalty, reasons };
}

// ── Batch ─────────────────────────────────────────────────────────────────────

/** Score all jobs and return them sorted by score descending. */
export function scoreJobs(jobs: NormalizedJob[]): RankedJob[] {
  return jobs
    .map((job) => {
      const match = scoreJob(job);
      return {
        ...job,
        matchScore: match.score,
        matchedSkills: match.matchedSkills,
        reasons: match.reasons,
        breakdown: match.breakdown,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}
