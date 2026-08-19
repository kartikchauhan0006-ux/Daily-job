# Daily Job Alert Bot

A production-ready TypeScript/Node.js bot that runs daily via GitHub Actions, fetches
frontend/React job postings from multiple public job APIs, filters and scores them against
a 3–6 YOE frontend engineer profile, and sends a clean HTML email digest via Resend.

---

## What It Does

1. **Fetches** from 7 public APIs, no auth: Greenhouse, Lever, Ashby,
   SmartRecruiters, Himalayas, RemoteOK, Remotive
2. **Normalizes** each posting once — strips HTML, extracts years-of-experience
   requirements, seniority band, and location eligibility
3. **Filters** out only what is definitively inapplicable (non-IC, wrong
   seniority band, wrong engineering domain, non-engineering functions)
4. **Scores** relevance 0–100 across role fit, stack, seniority, location
   eligibility and recency
5. **Ranks**, then **deduplicates** on a source-independent identity so the same
   role from two boards appears once
6. **Selects** with a total cap, a per-company cap, and slots reserved for
   India-applicable roles
7. **Emails** the digest via Resend every morning at 06:30 IST
8. **Tracks** emailed jobs in SQLite so you never receive the same job twice

### Pipeline

```
Sources → Fetch → Normalize → Filter → Relevance Score → Rank
        → Deduplicate → Select → Email → Mark sent
```

Scoring happens **before** deduplication, so when the same role appears on two
boards the better-scoring record (usually the one with the India-eligible
location) is the one kept.

---

## Architecture

```
src/
├── config/
│   ├── profile.ts             # ★ Candidate profile — the single tuning surface
│   └── companies.ts           # Verified company slugs per ATS platform
├── sources/
│   ├── JobSource.ts           # fetchAllJobs() + JobSource interface
│   ├── greenhouse.ts          # Greenhouse Job Board API (per-company)
│   ├── lever.ts               # Lever v0 public postings API (per-company)
│   ├── ashby.ts               # Ashby public job board API (per-company)
│   ├── smartrecruiters.ts     # SmartRecruiters (per-company, structured country)
│   ├── himalayas.ts           # Himalayas remote board (paginated)
│   ├── remoteok.ts            # RemoteOK public feed
│   └── remotive.ts            # Remotive API (degraded, low volume)
├── normalize/normalizeJob.ts  # HTML strip + YOE / seniority / location parsing
├── filters/jobFilter.ts       # Minimal hard filter (inapplicable roles only)
├── ranking/
│   ├── jobRanker.ts           # 0–100 weighted relevance score
│   └── select.ts              # Caps, per-company limit, India reserve
├── matching/
│   ├── JobMatcher.ts          # Interface + factory (createMatcher)
│   ├── deterministicMatcher.ts # Default — uses jobRanker, no API key needed
│   └── aiMatcher.ts           # Optional OpenAI matcher
├── database/
│   ├── database.ts            # SQLite open, upsert, markSent, pruneOld
│   └── migrations.ts          # Versioned schema migrations
├── email/
│   ├── emailTemplate.ts       # HTML email builder (table-based, email-safe)
│   └── emailService.ts        # Resend integration
├── utils/
│   ├── text.ts                # stripHtml + word-boundary matching
│   ├── fetchJson.ts           # Timeout + bounded retry for all sources
│   ├── deduplicate.ts         # Source-independent identity + collapsing
│   └── logger.ts              # Structured [INFO/WARN/ERROR/DEBUG] logger
└── index.ts                   # Main orchestrator
```

**Tuning lives in one file.** `src/config/profile.ts` holds the role families,
skill weights, reject patterns, location tokens and score weights. Changing what
counts as relevant should never mean editing pipeline code.

---

## Prerequisites

- Node.js ≥ 20
- pnpm ≥ 9
- A [Resend](https://resend.com) account (free tier: 3,000 emails/month)

---

## Installation

```bash
git clone <your-repo>
cd daily-job-alert-bot
pnpm install
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in:

| Variable | Required | Description |
|---|---|---|
| `RESEND_API_KEY` | Yes | From [resend.com/api-keys](https://resend.com/api-keys) |
| `ALERT_EMAIL_TO` | Yes | Your email address |
| `ALERT_EMAIL_FROM` | No | Sender address (default: Resend shared domain) |
| `DATABASE_PATH` | No | SQLite path (default: `./data/jobs.db`) |
| `OPENAI_API_KEY` | No | Enables AI-powered matching |
| `DRY_RUN` | No | `true` to skip email (default: `false`) |
| `MIN_SCORE_TO_SEND` | No | Minimum score for email inclusion (default: `30`) |
| `MAX_JOBS_PER_EMAIL` | No | Maximum jobs per email (default: `20`) |
| `DEBUG` | No | `true` for verbose logs (default: `false`) |

---

## Running Locally

```bash
# Search jobs and print results (no email sent)
pnpm jobs:search

# Full run — fetch, score, and send email
pnpm jobs:run

# Send a test email with a synthetic job
pnpm email:test

# Run tests
pnpm test

# TypeScript type check
pnpm typecheck
```

---

## How Filtering Works

The filter is deliberately **minimal**. It does not decide relevance — the
scorer does. It removes only what is definitively inapplicable:

| Check | Examples removed |
|---|---|
| Not an individual contributor | Engineering Manager, Director, VP, Head of |
| Wrong seniority band | Intern, New Grad, Junior, Staff Engineer, Principal, Architect |
| Not an engineering role | Recruiter, Product Manager, Designer, Solutions Engineer |
| Different engineering domain | Backend, Data, ML/AI, DevOps, QA, Security, C++, iOS, Android |
| Adjacent domain with no frontend content | "Mobile Engineer" with <3 frontend signals |
| Experience far out of band | "15+ years of experience" |
| No frontend signal at all | A pure Go/Kubernetes role titled "Software Engineer" |

Notably, **the job title no longer has to contain a frontend keyword.** A role
titled "Software Engineer", "Full Stack Engineer" or "Product Engineer" whose
description is React and TypeScript work is kept and scored on its merits.

Experience parsing collects *every* requirement in the description and keeps the
job if **any** of them could fit, with 3 years of slack on the upper bound. A
stray "12+ years" in a long JD no longer disqualifies the posting.

## How Relevance Scoring Works

Each job scores 0–100 across five weighted components:

| Component | Weight | What it measures |
|---|---|---|
| **Role fit** | 28 | Graded, not binary — see below |
| **Stack** | 27 | Weighted skill matches: React 10, TypeScript 9, Next.js 7, … |
| **Seniority fit** | 17 | Title band (mid/senior best) plus stated YOE overlap with 3–6 |
| **Location eligibility** | 23 | India 100%, remote-open 95%, unknown 45%, region-fenced 15%, foreign on-site 5% |
| **Recency** | 5 | Full marks within 48h, decaying to 0 past ~3 weeks |

Penalties are then subtracted: off-profile stacks (PHP, WordPress, jQuery,
Salesforce) and adjacent disciplines in the title (React Native, mobile) so they
can still appear without displacing core web roles.

**Role fit is graded in three tiers:**

- **Tier 1** — the title proves it (`frontend`, `react`, `ui engineer`,
  `web developer`, `design systems`) → full marks.
- **Tier 2** — the title is ambiguous (`software engineer`, `full stack`,
  `product engineer`, `SDE`, `member of technical staff`) → 40% baseline, the
  rest earned by counting distinct frontend markers in the description.
- **Tier 3** — an unrecognised title still qualifies on overwhelming evidence.

This is what recovers React roles whose titles never say "frontend". All keyword
matching is **word-boundary aware and runs on HTML-stripped text**, so `vite`
does not match "invite", `react` does not match "reactive", `ios` does not match
"Studios", and HTML attributes never score.

## How Selection Works

Qualifying jobs are chosen with three constraints:

1. `MIN_SCORE_TO_SEND` (default 45)
2. `MAX_JOBS_PER_COMPANY` (default 3) — one large board cannot fill the digest
3. `RESERVE_INDIA_SLOTS` (default 8) — slots held for India-based or
   India-open-remote roles, so high-scoring US-only postings cannot crowd out
   applicable ones

**Nothing that qualifies is thrown away.** Suppression is keyed on `sent_at`, so
a job that qualified but did not fit today stays eligible and carries over. The
email reports how many were held back.

## Configuring Job Preferences

Edit **`src/config/profile.ts`** — it is the single tuning surface:

| Constant | Controls |
|---|---|
| `TARGET_MIN_YOE` / `TARGET_MAX_YOE` | Experience band (default 3–6) |
| `TITLE_TIER1` / `TITLE_TIER2` | Which titles are certain vs. ambiguous |
| `FRONTEND_MARKERS` | Signals that corroborate an ambiguous title |
| `SKILLS` / `SKILL_PENALTIES` | Stack weights |
| `REJECT_*` | Hard-reject patterns |
| `INDIA_TOKENS`, `REMOTE_*_TOKENS` | Location eligibility |
| `WEIGHTS` | Component weights (must sum to 100) |

To widen or tighten the digest without touching code, adjust
`MIN_SCORE_TO_SEND`. To add companies, add verified slugs to
`src/config/companies.ts`.

---

## Adding a New Job Source

1. Create `src/sources/mySource.ts` implementing the `JobSource` interface:

```typescript
import type { Job, JobSource } from '../types.js';

export class MySource implements JobSource {
  readonly name = 'mysource';
  async fetchJobs(): Promise<Job[]> {
    // fetch and map to Job[]
  }
}
```

2. Add it to the `buildSources()` array in `src/sources/JobSource.ts`.

That's it — the orchestrator picks it up automatically.

---

## Enabling AI Matching

Set the `OPENAI_API_KEY` environment variable. The bot will automatically use
`AIMatcher` (GPT-4o-mini) instead of the deterministic scorer.

If the OpenAI API call fails for any reason, the deterministic matcher is used
as a fallback — the bot always produces a result.

---

## GitHub Actions Setup

### 1. Push this repo to GitHub

### 2. Add repository secrets

Go to **Settings → Secrets and variables → Actions** and add:

| Secret | Value |
|---|---|
| `RESEND_API_KEY` | Your Resend API key |
| `ALERT_EMAIL_TO` | Your email address |
| `ALERT_EMAIL_FROM` | Verified sender (or `onboarding@resend.dev` for testing) |

### 3. Enable the workflow

The workflow at `.github/workflows/daily-job-alert.yml` runs automatically at
**06:30 AM IST** every day. You can also trigger it manually from the
**Actions** tab using **workflow_dispatch**.

### 4. Test manually

Click **Run workflow** on the Actions page. Select **Dry run: true** to fetch
and score jobs without sending an email.

---

## How Database Persistence Works

GitHub Actions runners are ephemeral — the filesystem is wiped after each run.
This bot uses `dawidd6/action-download-artifact` to download the SQLite database
file from the most recent successful workflow run at the start of each execution,
and `actions/upload-artifact` to save the updated file at the end.

The artifact is retained for 90 days. Since the workflow runs daily, the database
is never more than 1 day old when downloaded.

On the very first run there is no previous artifact — the step warns and continues,
creating a fresh database.

---

## Job Sources and Limitations

| Source | Auth | Coverage | Notes |
|---|---|---|---|
| **Greenhouse** | none | ~28 verified boards | Per-company only; `?content=true` returns full JDs |
| **Ashby** | none | ~35 verified orgs | Many companies migrated here from Greenhouse/Lever |
| **Himalayas** | none | ~99k postings, paginated | Widest net; publishes `locationRestrictions` incl. India |
| **Lever** | none | ~6 verified sites | Most well-known slugs no longer exist |
| **SmartRecruiters** | none | ~7 companies | Only source with a structured `location.country` |
| **RemoteOK** | none | ~100 latest | Generic feed; tag/limit params are ignored by the API |
| **Remotive** | none | ~17 | API degraded — returns the same rows regardless of params |

**Slugs must be verified.** Greenhouse, Lever, Ashby and SmartRecruiters have no
cross-company search, so coverage is exactly the slug list in
`src/config/companies.ts`. Slugs go stale as companies switch ATS:

```bash
curl -sI "https://boards-api.greenhouse.io/v1/boards/<slug>/jobs"
curl -sI "https://api.lever.co/v0/postings/<slug>?mode=json"
curl -sI "https://api.ashbyhq.com/posting-api/job-board/<slug>"
curl -s  "https://api.smartrecruiters.com/v1/companies/<Id>/postings?limit=1"
```

**Ideas for further coverage:** Workable, Recruitee and Personio all expose
public per-company endpoints in the same style. Adzuna has genuine India
coverage but requires an API key. Naukri and LinkedIn have no public API.

**Posting freshness.** Greenhouse, Lever and Ashby return every *open*
requisition, and their date fields are last-modified timestamps rather than
publication dates. `MAX_JOB_AGE_HOURS` is therefore a wide safety net (30 days),
not a relevance gate; recency is scored instead. `first_seen_at` records when the
bot first discovered a job, and once emailed (`sent_at` set) it never reappears.

## Troubleshooting

**Too few jobs?** Run `DEBUG=true pnpm jobs:search`. The run prints a funnel with
per-source fetch counts and a rejection tally by bucket, which shows exactly
which stage is dropping jobs. Then lower `MIN_SCORE_TO_SEND`, raise
`HIMALAYAS_PAGES`, or add company slugs.

**A source reports 0 jobs?** Its slugs are probably stale — verify them with the
commands above.

**`better-sqlite3` fails to load locally.** The prebuilt binary is tied to a
Node major version. Use Node 22 (as CI does) or run `pnpm rebuild better-sqlite3`.
