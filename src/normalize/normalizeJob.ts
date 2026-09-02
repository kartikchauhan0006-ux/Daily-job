import type { Job, NormalizedJob, LocationClass, SeniorityBand, YoeRequirement } from '../types.js';
import { stripHtml, hasAnyWord, hasWord } from '../utils/text.js';
import {
  INDIA_TOKENS,
  INDIA_PREFERRED_TOKENS,
  REMOTE_TOKENS,
  REMOTE_OPEN_TOKENS,
  REMOTE_RESTRICTED_TOKENS,
  ONSITE_ONLY_TOKENS,
} from '../config/profile.js';

/**
 * Normalization stage — runs once per job, before filtering and scoring.
 *
 * Previously every stage re-derived `${title} ${description}`.toLowerCase()
 * from raw HTML on every keyword check. Now each job is parsed exactly once
 * into plain text plus the structured facts the later stages need.
 */
export function normalizeJob(job: Job): NormalizedJob {
  const text = stripHtml(job.description);
  const titleLower = job.title.toLowerCase().replace(/\s+/g, ' ').trim();
  const textLower = text.toLowerCase();

  // Prefer structured eligibility when the source provides it. Himalayas
  // returns `locationRestrictions: ["India"]` and SmartRecruiters returns an
  // ISO country code, both of which are far more reliable than parsing a
  // free-text location label like "Remote — Bengaluru, KA, IN".
  const restrictions = (job.locationRestrictions ?? []).join(', ');
  const locationLower = [job.location ?? '', restrictions]
    .filter(Boolean)
    .join(', ')
    .toLowerCase();

  return {
    ...job,
    text,
    titleLower,
    locationLower,
    // Title is repeated so title terms also count as description signal,
    // but title-specific checks use `titleLower` directly.
    searchText: `${titleLower}\n${textLower}`,
    yoe: extractYoeRequirements(textLower),
    seniority: classifySeniority(titleLower, textLower),
    locationClass: classifyLocation(locationLower, textLower),
    isRemote: hasAnyWord(locationLower, REMOTE_TOKENS) || hasAnyWord(textLower, REMOTE_TOKENS),
  };
}

export function normalizeJobs(jobs: Job[]): NormalizedJob[] {
  return jobs.map(normalizeJob);
}

// ── Years of experience ───────────────────────────────────────────────────────

/**
 * Extract every years-of-experience requirement in the description.
 *
 * The old implementation `return`ed inside a `while` loop, so it only ever
 * examined the FIRST year-figure in the text — one stray "8+ years" anywhere
 * in an 8,000-character JD rejected the whole job. This collects all of them
 * so the filter can reason over the full set.
 *
 * Only figures that sit near experience-ish wording are collected, so
 * "trusted by teams for 10 years" is not read as a requirement.
 */
export function extractYoeRequirements(text: string): YoeRequirement[] {
  const out: YoeRequirement[] = [];

  // "3-6 years", "3 to 6 years", "3–6 yrs"
  const range = /(\d{1,2})\s*(?:[-–—]|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/gi;
  // "5+ years", "minimum 5 years", "at least 5 years", "5 years of"
  const single = /(?:(?:minimum|min\.?|at\s+least|over|more\s+than)\s+)?(\d{1,2})\s*\+?\s*(?:years?|yrs?)/gi;

  for (const m of text.matchAll(range)) {
    if (!isExperienceContext(text, m.index ?? 0, m[0].length)) continue;
    const lo = Number(m[1]);
    const hi = Number(m[2]);
    if (!isPlausibleYoe(lo) || !isPlausibleYoe(hi) || hi < lo) continue;
    out.push({ min: lo, max: hi, raw: m[0].trim() });
  }

  for (const m of text.matchAll(single)) {
    if (!isExperienceContext(text, m.index ?? 0, m[0].length)) continue;
    const n = Number(m[1]);
    if (!isPlausibleYoe(n)) continue;
    // Skip figures already captured as part of a range match.
    if (out.some((r) => r.raw.includes(m[1] ?? ''))) continue;
    const isOpenEnded = /\+|minimum|min\.?|at\s+least|over|more\s+than/i.test(m[0]);
    out.push({ min: n, max: isOpenEnded ? undefined : n, raw: m[0].trim() });
  }

  return out;
}

/** Guards against non-requirement year figures ("founded 10 years ago"). */
function isExperienceContext(text: string, index: number, length: number): boolean {
  const before = text.slice(Math.max(0, index - 90), index);
  const after = text.slice(index + length, index + length + 60);
  const window = `${before} ${after}`;
  if (/\b(founded|since|ago|anniversary|history|old|warranty|vesting|tenure)\b/.test(window)) {
    return false;
  }
  return /\b(experience|exp\.?|background|working|professional|building|developing|hands[\s-]on|industry|relevant|proven|track\s+record|expertise|practice)\b/.test(
    window,
  );
}

function isPlausibleYoe(n: number): boolean {
  return n >= 0 && n <= 30;
}

// ── Seniority ─────────────────────────────────────────────────────────────────

export function classifySeniority(title: string, text: string): SeniorityBand {
  if (/\b(intern(ship)?|graduate|fresher|trainee|apprentice)\b/.test(title)) return 'intern';
  if (/\b(junior|jr\.?|entry[\s-]?level)\b/.test(title)) return 'junior';
  if (/\b(staff\s+[\w\s]*?(engineer|developer|swe)|principal|distinguished|fellow|architect)\b/.test(title)) {
    return 'staff+';
  }
  if (/\b(lead|tech\s+lead|team\s+lead)\b/.test(title)) return 'lead';
  if (/\b(senior|sr\.?|iii|3)\b/.test(title)) return 'senior';
  if (/\b(mid[\s-]?level|midlevel|ii|2)\b/.test(title)) return 'mid';
  // Fall back to description hints
  if (/\bmid[\s-]?level\b/.test(text)) return 'mid';
  if (/\bsenior\b/.test(text)) return 'senior';
  return 'unspecified';
}

// ── Location eligibility ──────────────────────────────────────────────────────

/**
 * Classify a posting by how applicable its location is to a candidate based in
 * Gurgaon (Delhi NCR).
 *
 * Two generations of fixes live here. First, the old ranker gave a flat +10 to
 * anything containing the word "remote" — which is nearly every JD — and never
 * distinguished "Remote - India" from "Remote - US only". Second, everything
 * in India then collapsed into one class, so an on-site Bengaluru role scored
 * identically to an on-site Gurgaon one despite requiring a house move.
 *
 * The India branch now answers "do I have to relocate?":
 *
 *   NCR city named            -> india-preferred  (home metro, no move)
 *   India + remote, no city   -> remote-open      (work from NCR)
 *   another Indian city       -> india-other      (relocation)
 *   India, no city, on-site   -> india-other      (assume relocation)
 */
export function classifyLocation(location: string, text: string): LocationClass {
  const inIndia = hasAnyWord(location, INDIA_TOKENS);
  const remoteInLocation = hasAnyWord(location, REMOTE_TOKENS);
  const onsiteOnly = ONSITE_ONLY_TOKENS.some((t) => text.includes(t));

  if (inIndia) {
    // The home metro wins outright, remote or not.
    if (hasAnyWord(location, INDIA_PREFERRED_TOKENS)) return 'india-preferred';
    // "Remote — India" with no city attached is remote-from-anywhere, which
    // for this candidate is as good as NCR and better than relocating.
    if (remoteInLocation && !onsiteOnly) return 'remote-open';
    return 'india-other';
  }

  if (remoteInLocation && !onsiteOnly) {
    // "Remote" with an explicit region fence
    if (hasAnyWord(location, REMOTE_OPEN_TOKENS)) return 'remote-open';
    if (hasAnyWord(location, REMOTE_RESTRICTED_TOKENS)) return 'remote-restricted';
    // Bare "Remote" with no region — check the description for India eligibility
    if (hasWord(text, 'india') || hasAnyWord(text, ['worldwide', 'anywhere', 'apac', 'asia'])) {
      return 'remote-open';
    }
    return 'remote-unspecified';
  }

  // Not remote and not India -> a physical office abroad, unless the
  // description reveals an India presence.
  if (location.trim().length > 0 && !/\b(unknown|n\/a|multiple)\b/.test(location)) {
    if (hasAnyWord(text, INDIA_PREFERRED_TOKENS)) return 'india-preferred';
    if (hasWord(text, 'india')) return 'india-other';
    return 'onsite-foreign';
  }

  return 'unknown';
}
