import crypto from 'node:crypto';
import type { Job } from '../types.js';
import { jobExists } from '../database/database.js';
import type Database from 'better-sqlite3';

/**
 * Generate a stable, source-independent ID for a job posting.
 *
 * Strategy: SHA-256 of (source + company + normalizedTitle + url), first 40 hex chars.
 *
 * Normalization removes:
 *  - Trailing markers: "(Remote)", "(Contract)", "(Req #NNNN)", "[JR-NNNN]"
 *  - Case differences
 *  - Extra whitespace
 *
 * 40 hex chars = 160 bits — no practical collision risk.
 */
export function generateJobId(
  source: string,
  company: string,
  title: string,
  url: string,
): string {
  const normalizedTitle = normalizeTitle(title);
  const normalizedCompany = company.toLowerCase().trim();
  const input = `${source}::${normalizedCompany}::${normalizedTitle}::${url}`;
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex').slice(0, 40);
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    // Remove job codes like (Req #12345), [JR-1234], #12345
    .replace(/[\[(#]+(req\s*#?\s*\d+|jr[-\s]*\d+|\d{4,})[\])]/gi, '')
    // Remove trailing location/type markers
    .replace(/\(?(remote|contract|full.?time|part.?time|hybrid|on.?site)\)?/gi, '')
    // Collapse whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Assign stable IDs to each job and return only those NOT already in the database.
 * Mutates job.id in-place.
 */
export function deduplicateJobs(jobs: Job[], db: Database.Database): Job[] {
  const seen = new Set<string>();
  const result: Job[] = [];

  for (const job of jobs) {
    const id = generateJobId(job.source, job.company, job.title, job.url);
    job.id = id;

    // Skip if seen in this batch (same job from two sources)
    if (seen.has(id)) continue;
    seen.add(id);

    // Skip if already stored in DB (previously fetched)
    if (jobExists(db, id)) continue;

    result.push(job);
  }

  return result;
}
