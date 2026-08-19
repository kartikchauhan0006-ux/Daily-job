import type { Job, JobSource, HimalayasResponse, HimalayasJob } from '../types.js';
import { logger } from '../utils/logger.js';

/**
 * Himalayas remote job board.
 *
 * Two problems were fixed here:
 *
 *  1. The mapper read `raw.company.name` and `raw.postedAt`. The API actually
 *     returns `companyName` (a string) and `pubDate` (unix seconds), so every
 *     request threw `Cannot read properties of undefined` and the source
 *     contributed zero jobs on every run.
 *
 *  2. The `q=` search parameter is silently ignored by this endpoint — asking
 *     for "react frontend" returns fire-alarm technicians and ad specialists.
 *     Relying on it meant even a working mapper would have yielded noise.
 *     Instead we page through the recent-jobs feed (`offset` does work, and
 *     `limit` is capped at 20 server-side) and let our own scorer decide
 *     relevance. The feed carries ~99k postings including India-eligible ones.
 */
/** Server-side cap: `limit` above 20 is ignored, so paging is the only lever. */
const PAGE_SIZE = 20;
/**
 * 75 pages x 20 = the 1,500 most recent postings. This is the widest net in
 * the pipeline and the main source of India-eligible roles, since Himalayas
 * publishes `locationRestrictions` per posting.
 */
const DEFAULT_PAGES = 75;

/** Read lazily so the page budget can be overridden per run (and in tests). */
function configuredPages(): number {
  const raw = Number(process.env['HIMALAYAS_PAGES']);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_PAGES;
}
const FETCH_TIMEOUT_MS = 12_000;
const PAGE_DELAY_MS = 250;

/**
 * The API frequently returns the literal placeholder string "name" in
 * `companyName` (verified live across multiple pages). Left as-is this both
 * displays wrongly and corrupts deduplication, which keys on company+title —
 * every unrelated company called "name" would collapse into one. `companySlug`
 * is always correct, so derive the display name from it when needed.
 */
function resolveCompany(raw: HimalayasJob): string {
  const given = (raw.companyName ?? '').trim();
  if (given && given.toLowerCase() !== 'name') return given;
  const slug = (raw.companySlug ?? '').trim();
  if (!slug) return 'Unknown';
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function toJob(raw: HimalayasJob): Job {
  const url = raw.applicationLink ?? raw.guid ?? '';
  return {
    id: '',
    title: raw.title,
    company: resolveCompany(raw),
    location: (raw.locationRestrictions ?? []).join(', ') || 'Remote',
    description: raw.description ?? raw.excerpt ?? '',
    url,
    source: 'himalayas',
    postedAt: raw.pubDate ? new Date(raw.pubDate * 1000) : undefined,
    employmentType: raw.employmentType,
    seniorityHints: raw.seniority,
    locationRestrictions: raw.locationRestrictions,
    tags: [...(raw.categories ?? []), ...(raw.parentCategories ?? [])],
    ...(raw.minSalary != null ? { minSalary: raw.minSalary } : {}),
    ...(raw.maxSalary != null ? { maxSalary: raw.maxSalary } : {}),
    ...(raw.currency ? { salaryCurrency: raw.currency } : {}),
  };
}

export class HimalayasSource implements JobSource {
  readonly name = 'himalayas';

  constructor(private readonly pages: number = configuredPages()) {}

  async fetchJobs(): Promise<Job[]> {
    const all: Job[] = [];

    for (let page = 0; page < this.pages; page++) {
      const offset = page * PAGE_SIZE;
      try {
        const batch = await this.fetchPage(offset);
        if (batch.length === 0) {
          logger.debug('[himalayas] empty page at offset %d — stopping', offset);
          break;
        }
        all.push(...batch);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn('[himalayas] page at offset %d failed: %s', offset, msg);
        // A single bad page should not abandon the pages already collected.
      }
      if (page < this.pages - 1) {
        await new Promise((r) => setTimeout(r, PAGE_DELAY_MS));
      }
    }

    return all;
  }

  private async fetchPage(offset: number): Promise<Job[]> {
    const url = `https://himalayas.app/jobs/api?limit=${PAGE_SIZE}&offset=${offset}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Himalayas HTTP ${res.status}`);
    const data = (await res.json()) as HimalayasResponse;
    return (data.jobs ?? [])
      // Guard against partial records rather than throwing on the whole page.
      .filter((j): j is HimalayasJob => Boolean(j?.title && (j?.companyName || j?.companySlug)))
      .map(toJob);
  }
}
