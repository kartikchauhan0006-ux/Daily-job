# Daily Job Alert Bot

A production-ready TypeScript/Node.js bot that runs daily via GitHub Actions, fetches
frontend/React job postings from multiple public job APIs, filters and scores them against
a 3–6 YOE frontend engineer profile, and sends a clean HTML email digest via Resend.

---

## What It Does

1. **Fetches** jobs from Greenhouse, Lever, Ashby, and Remotive (all public APIs, no auth)
2. **Filters** for frontend/React roles targeting 3–6 years of experience
3. **Scores** each job 0–100 based on tech stack, seniority, location, and remote eligibility
4. **Deduplicates** using a stable SHA-256 hash — same job from two sources appears only once
5. **Emails** the top matching jobs via Resend every morning at 06:30 IST
6. **Tracks** sent jobs in SQLite so you never receive the same job twice

---

## Architecture

```
src/
├── config/companies.ts        # Curated company slugs per ATS platform
├── sources/
│   ├── JobSource.ts           # fetchAllJobs() + JobSource interface
│   ├── greenhouse.ts          # Greenhouse Job Board API (per-company)
│   ├── lever.ts               # Lever v0 public postings API (per-company)
│   ├── ashby.ts               # Ashby public job board API (per-company)
│   └── remotive.ts            # Remotive API (aggregated, no company list)
├── filters/jobFilter.ts       # Hard pass/fail filter (title + experience)
├── ranking/jobRanker.ts       # 0–100 deterministic scoring system
├── matching/
│   ├── JobMatcher.ts          # Interface + factory (createMatcher)
│   ├── deterministicMatcher.ts # Default — uses jobRanker, no API key needed
│   └── aiMatcher.ts           # Optional OpenAI GPT-4o-mini matcher
├── database/
│   ├── database.ts            # SQLite open, upsert, markSent, pruneOld
│   └── migrations.ts          # Versioned schema migrations
├── email/
│   ├── emailTemplate.ts       # HTML email builder (table-based, email-safe)
│   └── emailService.ts        # Resend integration
├── utils/
│   ├── deduplicate.ts         # generateJobId + deduplicateJobs
│   └── logger.ts              # Structured [INFO/WARN/ERROR/DEBUG] logger
└── index.ts                   # Main orchestrator
```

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

## How Job Filtering Works

The filter in `src/filters/jobFilter.ts` applies four checks in order:

1. **Title include** — Title must contain at least one frontend keyword:
   `frontend`, `front-end`, `react`, `ui engineer`, `next.js`, etc.

2. **Title exclude** — Title must not contain role disqualifiers:
   `backend`, `devops`, `flutter`, `ios`, `android`, `qa engineer`,
   `junior`, `staff`, `principal`, `manager`, etc.

3. **Description exclude** — Explicit non-frontend phrases in description:
   `"ios developer"`, `"android developer"`, `"backend engineer"`, etc.

4. **Experience range** — If the description mentions a year range (e.g. `4-7 years`
   or `8+ years`), it must overlap with the 3–6 YOE target. If no experience is
   mentioned, the job passes.

---

## How Ranking Works

Each job is scored 0–100 across five categories:

| Category | Max pts | Key signals |
|---|---|---|
| Title match | 20 | `frontend`/`react` in title, seniority keywords |
| Tech stack | 50 | React (+15), TypeScript (+12), Next.js (+10), GraphQL, Jest, Storybook… |
| Experience fit | 15 | Description matches 3–6 YOE sweet-spot patterns |
| Remote / location | 10 | "remote", "distributed", or preferred Indian city |
| Seniority fit | 5 | Mid-level assumed (5 pts), senior (3 pts), staff/principal (1 pt) |

Negative signals (PHP: -5, jQuery: -3) reduce the tech stack score.

Only jobs with `matchScore >= MIN_SCORE_TO_SEND` (default 30) are included in the email.

---

## Configuring Job Preferences

To target different roles or locations, edit `src/filters/jobFilter.ts` and
`src/ranking/jobRanker.ts`. The keyword arrays at the top of each file control
the filtering and scoring behaviour.

To add more companies to query, add their slugs to `src/config/companies.ts`.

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

| Source | Coverage | Notes |
|---|---|---|
| **Greenhouse** | ~36 curated companies | Add more slugs to `companies.ts` |
| **Lever** | ~30 curated companies | Add more slugs to `companies.ts` |
| **Ashby** | ~15 YC-backed startups | Add more slugs to `companies.ts` |
| **Remotive** | All remote tech jobs | Aggregated feed, global coverage |

**Key limitation**: Greenhouse, Lever, and Ashby require per-company queries — there
is no "search all companies" API. Add company slugs to `src/config/companies.ts`
to expand coverage. Many Indian tech companies (Razorpay, CRED, Zomato, Meesho) also
use these platforms — look up their ATS slugs and add them.

**Posting freshness**: Greenhouse and Lever return all *open* positions, not just
newly posted ones. The `first_seen_at` timestamp in the database tracks when the
bot first discovered a job. Once a job is emailed (`sent_at` is set), it will never
appear in future digests regardless of how long it remains open.
