import type { NormalizedJob, JobMatcher, JobMatch } from '../types.js';
import { DeterministicMatcher } from './deterministicMatcher.js';
import { logger } from '../utils/logger.js';

const SYSTEM_PROMPT = `You are an expert technical recruiter evaluating job postings for a
mid-level frontend engineer with 3–6 years of experience specialising in React, TypeScript,
and Next.js. You will be given a job title and a snippet of the job description.

Respond ONLY with valid JSON in this exact format:
{
  "score": <integer 0-100>,
  "matchedSkills": [<string array of matched technologies>],
  "reasons": [<string array of 1-3 brief reasons why this matches or doesn't>]
}

Scoring guide:
- 80-100: Excellent match — React/TypeScript required, frontend-focused, 3-6 YOE
- 60-79:  Good match — mostly frontend, some preferred technologies
- 40-59:  Partial match — some frontend work but mixed stack
- 0-39:   Poor match — wrong domain or seniority level`;

const DESCRIPTION_MAX_CHARS = 1500;

/**
 * AI-powered matcher using OpenAI GPT-4o-mini.
 * Falls back to DeterministicMatcher on any error.
 *
 * Requires OPENAI_API_KEY environment variable.
 */
export class AIMatcher implements JobMatcher {
  private readonly fallback = new DeterministicMatcher();

  async match(job: NormalizedJob): Promise<JobMatch> {
    try {
      return await this.callOpenAI(job);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn('[ai-matcher] OpenAI call failed, using deterministic fallback: %s', msg);
      return this.fallback.match(job);
    }
  }

  private async callOpenAI(job: NormalizedJob): Promise<JobMatch> {
    const { OpenAI } = await import('openai');
    const client = new OpenAI({ apiKey: process.env['OPENAI_API_KEY'] });

    // `job.text` is already HTML-stripped by the normalize stage.
    const descSnippet = job.text.replace(/\s+/g, ' ').trim().slice(0, DESCRIPTION_MAX_CHARS);

    const userMessage = `Job Title: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location}\n\nDescription:\n${descSnippet}`;

    const response = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userMessage },
      ],
      temperature: 0,
      max_tokens: 300,
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error('Empty response from OpenAI');

    const parsed = JSON.parse(content) as {
      score?: unknown;
      matchedSkills?: unknown;
      reasons?: unknown;
    };

    const score =
      typeof parsed.score === 'number'
        ? Math.min(100, Math.max(0, Math.round(parsed.score)))
        : 0;

    const matchedSkills = Array.isArray(parsed.matchedSkills)
      ? (parsed.matchedSkills as unknown[]).filter((s): s is string => typeof s === 'string')
      : [];

    const reasons = Array.isArray(parsed.reasons)
      ? (parsed.reasons as unknown[]).filter((r): r is string => typeof r === 'string')
      : [];

    return { score, matchedSkills, reasons };
  }
}
