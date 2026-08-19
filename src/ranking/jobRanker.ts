import type { NormalizedJob, RankedJob, JobMatch, ScoreBreakdown, SeniorityBand, LocationClass } from '../types.js';
import { hasWord, countDistinct, matchesAny } from '../utils/text.js';
import {
  TITLE_TIER1,
  TITLE_TIER2,
  FRONTEND_MARKERS,
  FRONTEND_MARKER_STRONG,
  FRONTEND_MARKER_WEAK,
  SKILLS,
  SKILL_PENALTIES,
  ADJACENT_PENALTY,
  ADJACENT_PENALTY_POINTS,
  TARGET_MIN_YOE,
  TARGET_MAX_YOE,
  WEIGHTS,
} from '../config/profile.js';

/**
 * Relevance scorer — 0–100, five weighted components plus penalties.
 *
 * Replaces the previous additive keyword tally. Two things changed materially:
 *
 *  - **Role fit is graded, not binary.** A tier-1 title ("Frontend Engineer")
 *    scores full marks outright. An ambiguous title ("Software Engineer",
 *    "Product Engineer") starts low and is promoted by frontend evidence in
 *    the description. This is what surfaces React roles whose titles never
 *    say "frontend".
 *
 *  - **Every match is word-boundary aware and runs on stripped text**, so
 *    "vite" no longer matches "invite" and HTML attributes no longer score.
 */
export function scoreJob(job: NormalizedJob): JobMatch {
  const { titleLower, searchText } = job;
  const reasons: string[] = [];

  const frontendSignals = countDistinct(searchText, FRONTEND_MARKERS);

  // ── 1. Role fit (0–30) ─────────────────────────────────────────────────────
  const { role, roleReason } = scoreRole(titleLower, frontendSignals);
  reasons.push(roleReason);

  // ── 2. Skills (0–30) ───────────────────────────────────────────────────────
  const { skills, matchedSkills, penalty, penalisedTerms } = scoreSkills(searchText);
  if (matchedSkills.length > 0) {
    reasons.push(`Stack match: ${matchedSkills.slice(0, 8).join(', ')}`);
  }
  if (penalisedTerms.length > 0) {
    reasons.push(`Off-profile stack: ${penalisedTerms.join(', ')}`);
  }

  // ── 3. Seniority + experience fit (0–20) ───────────────────────────────────
  const { seniority, seniorityReason } = scoreSeniority(job);
  if (seniorityReason) reasons.push(seniorityReason);

  // ── 4. Location eligibility (0–15) ─────────────────────────────────────────
  const { location, locationReason } = scoreLocation(job.locationClass);
  reasons.push(locationReason);

  // ── 5. Recency (0–5) ───────────────────────────────────────────────────────
  const { recency, recencyReason } = scoreRecency(job.postedAt);
  if (recencyReason) reasons.push(recencyReason);

  // An adjacent-discipline title (React Native, mobile, backend) is a real but
  // secondary fit; deduct so it can still appear without displacing web roles.
  let totalPenalty = penalty;
  const adjacent = matchesAny(titleLower, ADJACENT_PENALTY);
  if (adjacent) {
    totalPenalty += ADJACENT_PENALTY_POINTS;
    reasons.push('Adjacent discipline rather than core web frontend');
  }

  const breakdown: ScoreBreakdown = {
    role,
    skills,
    seniority,
    location,
    recency,
    penalty: totalPenalty,
  };
  const raw = role + skills + seniority + location + recency + totalPenalty;
  const score = Math.max(0, Math.min(100, Math.round(raw)));

  return { score, matchedSkills, reasons, breakdown };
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
          ? `Generic title, but description is frontend-heavy (${frontendSignals} signals)`
          : `Generic title with ${frontendSignals} frontend signal(s) in the description`,
    };
  }

  // Tier 3: an unrecognised title can still qualify on overwhelming evidence.
  if (frontendSignals >= FRONTEND_MARKER_STRONG) {
    const evidence = Math.min(1, frontendSignals / (FRONTEND_MARKER_STRONG * 1.5));
    return {
      role: max * 0.5 * evidence,
      roleReason: `Unconventional title, frontend-heavy description (${frontendSignals} signals)`,
    };
  }

  return {
    role: frontendSignals >= FRONTEND_MARKER_WEAK ? max * 0.15 : 0,
    roleReason: `Weak role match (${frontendSignals} frontend signals)`,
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
  // having to name all 25 tracked technologies.
  const SATURATION = 34;
  const skills = Math.min(WEIGHTS.skills, (earned / SATURATION) * WEIGHTS.skills);

  let penalty = 0;
  const penalisedTerms: string[] = [];
  for (const { term, points, aliases } of SKILL_PENALTIES) {
    const variants = [term, ...(aliases ?? [])];
    if (variants.some((v) => hasWord(searchText, v))) {
      penalty += points;
      penalisedTerms.push(term);
    }
  }

  return { skills, matchedSkills, penalty: Math.max(-15, penalty), penalisedTerms };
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

/** 1.0 when the requirement sits inside [3,6]; decays as it drifts away. */
function yoeOverlap(min: number, max: number | undefined): number {
  const hi = max ?? min + 4;
  const overlap = Math.min(TARGET_MAX_YOE, hi) - Math.max(TARGET_MIN_YOE, min);
  if (overlap >= 0) return 1;
  // No overlap — decay by distance from the band.
  const distance = min > TARGET_MAX_YOE ? min - TARGET_MAX_YOE : TARGET_MIN_YOE - hi;
  return Math.max(0, 1 - distance / 4);
}

// ── Location ──────────────────────────────────────────────────────────────────

const LOCATION_FIT: Record<LocationClass, { fit: number; label: string }> = {
  india: { fit: 1.0, label: 'Based in India' },
  'remote-open': { fit: 0.95, label: 'Remote, open to India' },
  'remote-unspecified': { fit: 0.6, label: 'Remote, region unspecified' },
  unknown: { fit: 0.45, label: 'Location unknown' },
  'remote-restricted': { fit: 0.15, label: 'Remote but fenced to another region' },
  'onsite-foreign': { fit: 0.05, label: 'On-site outside India' },
};

function scoreLocation(cls: LocationClass): { location: number; locationReason: string } {
  const { fit, label } = LOCATION_FIT[cls];
  return { location: WEIGHTS.location * fit, locationReason: label };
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
