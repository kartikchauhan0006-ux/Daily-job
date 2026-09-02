import type { NormalizedJob, JobMatcher, JobMatch, AiRelevance, ScoreBreakdown } from '../types.js';
import { DeterministicMatcher } from './deterministicMatcher.js';
import { deterministicComponents } from '../ranking/jobRanker.js';
import { WEIGHTS, AI_JUDGED_WEIGHT } from '../config/profile.js';
import { resumeSummary } from '../config/resume.js';
import { logger } from '../utils/logger.js';

const DESCRIPTION_MAX_CHARS = 1500;
const MODEL = 'gpt-4o-mini';

/**
 * The model judges *relevance only* — role fit, stack overlap, domain
 * familiarity. It is never asked about location or seniority.
 *
 * Built from `resume.ts` so the model and the deterministic scorer are
 * reasoning about the same candidate. Previously this prompt was a hand-written
 * paragraph that had already drifted from the profile config it sat next to.
 */
function buildSystemPrompt(): string {
  return `You are an expert technical recruiter screening job postings for one specific candidate.

CANDIDATE PROFILE
${resumeSummary()}

YOUR TASK
Judge ONLY how relevant this posting is to the candidate's role fit, technical stack
overlap, and domain familiarity. Do NOT consider location, work authorisation,
seniority level, or how recently the job was posted — those are scored separately and
your opinion on them is discarded.

Respond ONLY with valid JSON in this exact format:
{
  "relevance": <integer 0-100>,
  "matchedSkills": [<technologies named in the posting that the candidate actually has>],
  "reasons": [<1-3 brief, specific reasons>]
}

RELEVANCE GUIDE
- 85-100: Core frontend role. React/TypeScript central. Often a domain the candidate
          has shipped in (B2B ops tooling, dashboards/CRM, fintech, healthcare, edtech,
          SEO/content web).
- 65-84:  Solidly frontend, or full-stack with a clear frontend majority.
- 40-64:  Mixed stack, or frontend work in an off-stack framework (Vue/Angular/Svelte),
          or a domain with no résumé overlap.
- 15-39:  Mostly another discipline with some UI work attached.
- 0-14:   Wrong discipline entirely (backend-only, data/ML, DevOps, QA, native mobile).

Only list a skill in matchedSkills if the POSTING asks for it AND the candidate has it.`;
}

/**
 * AI-assisted matcher: the model scores role/skills/domain, everything else
 * stays deterministic.
 *
 * The previous implementation let the model's number *replace the entire
 * score*. That silently discarded every rule in `profile.ts` the moment
 * `OPENAI_API_KEY` was set — India eligibility, the experience band, the
 * adjacency and framework penalties — and returned no `breakdown`, so the
 * digest lost its score explanation too. A US-only posting could outrank a
 * Gurgaon one purely on prose quality.
 *
 * Now the model owns `AI_JUDGED_WEIGHT` points (role + skills + domain) and
 * the deterministic scorer keeps seniority, location, recency and penalties.
 * Falls back to the fully deterministic matcher on any error.
 */
export class AIMatcher implements JobMatcher {
  private readonly fallback = new DeterministicMatcher();

  async match(job: NormalizedJob): Promise<JobMatch> {
    let relevance: AiRelevance;
    try {
      relevance = await this.callOpenAI(job);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('[ai-matcher] OpenAI call failed, using deterministic fallback: %s', msg);
      return this.fallback.match(job);
    }

    const det = deterministicComponents(job);
    const aiPoints = (relevance.relevance / 100) * AI_JUDGED_WEIGHT;

    // The model gives one number for three components; split it proportionally
    // so the breakdown still adds up and the e-mail can display it.
    const share = (weight: number): number => aiPoints * (weight / AI_JUDGED_WEIGHT);
    const breakdown: ScoreBreakdown = {
      role: share(WEIGHTS.role),
      skills: share(WEIGHTS.skills),
      domain: share(WEIGHTS.domain),
      seniority: det.seniority,
      location: det.location,
      recency: det.recency,
      penalty: det.penalty,
    };

    const raw = aiPoints + det.seniority + det.location + det.recency + det.penalty;
    const score = Math.max(0, Math.min(100, Math.round(raw)));

    return {
      score,
      matchedSkills: relevance.matchedSkills,
      reasons: [...relevance.reasons, ...det.reasons],
      breakdown,
    };
  }

  private async callOpenAI(job: NormalizedJob): Promise<AiRelevance> {
    const { OpenAI } = await import('openai');
    const client = new OpenAI({ apiKey: process.env['OPENAI_API_KEY'] });

    // `job.text` is already HTML-stripped by the normalize stage.
    const descSnippet = job.text.replace(/\s+/g, ' ').trim().slice(0, DESCRIPTION_MAX_CHARS);
    const userMessage = `Job Title: ${job.title}\nCompany: ${job.company}\n\nDescription:\n${descSnippet}`;

    const response = await client.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: userMessage },
      ],
      temperature: 0,
      max_tokens: 300,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error('Empty response from OpenAI');

    return parseRelevance(content);
  }
}

/**
 * Parse and clamp the model's JSON.
 *
 * Exported for testing: the model is the one part of the pipeline that can
 * return anything at all, so this needs to be provably total.
 */
export function parseRelevance(content: string): AiRelevance {
  const parsed = JSON.parse(content) as {
    relevance?: unknown;
    score?: unknown;
    matchedSkills?: unknown;
    reasons?: unknown;
  };

  // Accept `score` as well — earlier prompt revisions asked for that key, and
  // the model occasionally still reaches for it.
  const rawScore = typeof parsed.relevance === 'number' ? parsed.relevance : parsed.score;
  const relevance =
    typeof rawScore === 'number' && Number.isFinite(rawScore)
      ? Math.min(100, Math.max(0, Math.round(rawScore)))
      : 0;

  const matchedSkills = Array.isArray(parsed.matchedSkills)
    ? (parsed.matchedSkills as unknown[]).filter((s): s is string => typeof s === 'string')
    : [];

  const reasons = Array.isArray(parsed.reasons)
    ? (parsed.reasons as unknown[]).filter((r): r is string => typeof r === 'string')
    : [];

  return { relevance, matchedSkills, reasons };
}
