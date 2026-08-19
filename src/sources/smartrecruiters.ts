import type { Job, JobSource, SmartRecruitersListResponse, SmartRecruitersPosting, SmartRecruitersDetail } from '../types.js';
import { titleIsPlausible } from '../filters/jobFilter.js';
import { logger } from '../utils/logger.js';

/**
 * SmartRecruiters public postings API.
 *
 * Added specifically to improve India coverage, which was the weakest part of
 * the pipeline — the existing boards are almost entirely US-based, and only a
 * handful of Indian companies use Greenhouse/Lever/Ashby. Several large Indian
 * employers (Freshworks, Swiggy, MindTickle, Unacademy) publish here, and
 * unlike every other source SmartRecruiters returns a structured
 * `location.country`, so India eligibility is a fact rather than a guess.
 *
 * The API is two-step: the list endpoint has no description, so a detail
 * request is needed per posting. To keep that affordable, titles are screened
 * with `titleIsPlausible` first — the same reject patterns the main filter
 * uses, so nothing that would have survived filtering is dropped here. On a
 * Swiggy board of 53 sales/PM roles this removes essentially all of them.
 */
const BASE_URL = 'https://api.smartrecruiters.com/v1/companies';
const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const DETAIL_CONCURRENCY = 4;
const DETAIL_BUDGET_PER_COMPANY = 40;
const FETCH_TIMEOUT_MS = 12_000;

function sectionsToText(detail: SmartRecruitersDetail): string {
  const sections = detail.jobAd?.sections ?? {};
  return [
    sections.jobDescription?.text,
    sections.qualifications?.text,
    sections.additionalInformation?.text,
  ]
    .filter((t): t is string => Boolean(t))
    .join('\n\n');
}

function toJob(posting: SmartRecruitersPosting, detail: SmartRecruitersDetail | undefined, company: string): Job {
  const loc = posting.location;
  const parts = [loc?.city, loc?.region, loc?.country?.toUpperCase()].filter(Boolean);
  const locationLabel = loc?.remote ? `Remote — ${parts.join(', ')}` : (loc?.fullLocation ?? parts.join(', '));

  return {
    id: '',
    title: posting.name,
    company: posting.company?.name ?? company,
    location: locationLabel || 'Unknown',
    description: detail ? sectionsToText(detail) : '',
    url: detail?.applyUrl ?? detail?.postingUrl ?? `https://jobs.smartrecruiters.com/${company}/${posting.id}`,
    source: 'smartrecruiters',
    postedAt: posting.releasedDate ? new Date(posting.releasedDate) : undefined,
    employmentType: posting.typeOfEmployment?.label,
    // `country: 'in'` is authoritative, so surface it as a location restriction
    // for the normalizer rather than relying on string sniffing.
    ...(loc?.country ? { locationRestrictions: [countryLabel(loc.country)] } : {}),
  };
}

function countryLabel(code: string): string {
  return code.toLowerCase() === 'in' ? 'India' : code.toUpperCase();
}

export class SmartRecruitersSource implements JobSource {
  readonly name = 'smartrecruiters';

  constructor(private readonly companies: string[]) {}

  async fetchJobs(): Promise<Job[]> {
    const all: Job[] = [];
    for (const company of this.companies) {
      try {
        all.push(...(await this.fetchCompany(company)));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn('[smartrecruiters] "%s" failed: %s', company, msg);
      }
    }
    return all;
  }

  private async fetchCompany(company: string): Promise<Job[]> {
    const postings: SmartRecruitersPosting[] = [];

    for (let page = 0; page < MAX_PAGES; page++) {
      const url = `${BASE_URL}/${company}/postings?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (res.status === 404) {
        logger.debug('[smartrecruiters] 404 for "%s" — skipping', company);
        return [];
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for "${company}"`);
      const data = (await res.json()) as SmartRecruitersListResponse;
      const content = data.content ?? [];
      postings.push(...content);
      if (postings.length >= (data.totalFound ?? 0) || content.length < PAGE_SIZE) break;
    }

    const candidates = postings
      .filter((p) => Boolean(p?.name && p?.id))
      .filter((p) => titleIsPlausible(p.name))
      .slice(0, DETAIL_BUDGET_PER_COMPANY);

    logger.debug(
      '[smartrecruiters] %s: %d postings, %d worth fetching in detail',
      company,
      postings.length,
      candidates.length,
    );

    const jobs: Job[] = [];
    for (let i = 0; i < candidates.length; i += DETAIL_CONCURRENCY) {
      const batch = candidates.slice(i, i + DETAIL_CONCURRENCY);
      const settled = await Promise.allSettled(
        batch.map((p) => this.fetchDetail(company, p.id)),
      );
      settled.forEach((result, idx) => {
        const posting = batch[idx];
        if (posting === undefined) return;
        // A failed detail fetch still yields a usable record, minus description.
        const detail = result.status === 'fulfilled' ? result.value : undefined;
        jobs.push(toJob(posting, detail, company));
      });
    }

    return jobs;
  }

  private async fetchDetail(company: string, id: string): Promise<SmartRecruitersDetail | undefined> {
    const res = await fetch(`${BASE_URL}/${company}/postings/${id}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return undefined;
    return (await res.json()) as SmartRecruitersDetail;
  }
}
