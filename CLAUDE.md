# Daily Job Alert Bot

A cron job that fetches job postings from 7 ATS/board APIs, scores them against
one specific résumé, and e-mails the best matches once a day. Runs in GitHub
Actions at 01:00 UTC (06:30 IST). TypeScript, ESM, Node 20+, pnpm, SQLite.

The candidate is a React/TypeScript frontend engineer, ~3.6 years' experience,
based in Gurgaon (Delhi NCR).

## Commands

```bash
pnpm jobs:search   # DRY RUN — fetch, filter, score, print. No e-mail, no DB writes.
pnpm jobs:run      # Full run: also sends the e-mail and marks jobs sent.
pnpm test          # Vitest, 171 tests
pnpm typecheck     # tsc --noEmit
pnpm email:test    # Send one synthetic job through the real template
```

**`pnpm jobs:search` is the validation tool for any scoring or filtering
change.** Unit tests prove the rules do what you meant; only a live run tells
you what they do to 6,800 real postings. Always run it before calling a
scoring change done.

## Pipeline

```
sources → freshness → normalize → filter → score → rank → dedup
        → persist → select → e-mail → markSent
```

`src/index.ts` is the orchestrator. Three orderings are deliberate and load-bearing:

1. **Score before dedup.** When the same role appears on two boards, the
   better-scoring copy survives — usually the one with the India-eligible
   location. Dedup-first kept whichever was seen first.
2. **Persist before select.** Every candidate is written to the DB, but only
   *sent* jobs are suppressed later. A job crowded out by the per-e-mail cap
   stays eligible tomorrow instead of being buried forever.
3. **`markSent` only after a confirmed send.** A failed e-mail must not consume
   the jobs it failed to deliver.

## Where preferences live

`src/config/resume.ts` → `src/config/profile.ts` → everything else.

- **`resume.ts`** holds the *evidence*: career start date, skills with a
  proficiency tier and the résumé bullet that backs each one, domains shipped
  in, base location. Edit this when the résumé changes. A skill absent from
  here is deliberately unscored — testing tooling (Jest, Testing Library,
  Playwright) and Angular are both out, so a posting does not score better for
  demanding them.
- **`profile.ts`** turns that evidence into regexes, token lists, thresholds
  and weights. Edit this to change *behaviour*.
- Filter, ranker and normalizer read from `profile.ts` only. **Never put a
  preference in pipeline code.**

The split exists because the two had drifted: Vue and Svelte were scoring full
marks as "frontend" titles despite appearing nowhere on the résumé, and the
experience band was a static number nobody remembered to bump.

## Two-stage relevance — do not merge them

**Filter (`filters/jobFilter.ts`) removes only what is definitively
inapplicable.** Not an IC role, wrong seniority band, not engineering at all,
another engineering discipline, experience out of band, or no frontend
evidence anywhere. That is the whole list.

**Scorer (`ranking/jobRanker.ts`) decides relevance**, 0–100 across six
weighted components.

An earlier filter required a frontend keyword in the *title* and rejected
99.1% of the corpus — every "Software Engineer" role that was really a React
role became unreachable. If you find yourself adding a relevance rule to the
filter, it belongs in the scorer as a penalty instead. Off-stack frameworks are
the worked example: a Vue title is *scored down*, never filtered out, so a JD
reading "React, Vue or Angular" still surfaces.

## Invariants

- **`WEIGHTS` must sum to 100.** Asserted in `tests/profile.test.ts`.
- **`titleIsPlausible` must stay a strict subset of `filterJob`'s rejects.**
  The SmartRecruiters source screens titles with it before spending one HTTP
  request per posting. If it rejects something the full filter would keep,
  those jobs vanish without landing in any rejection bucket. Guarded by a test.
- **All keyword matching goes through `utils/text.ts`.** `hasWord` /
  `countDistinct` / `matchesAny` are word-boundary aware via lookarounds (not
  `\b`, which misbehaves next to `.` and `+`, so `next.js` and `c++` work).
  Never use raw `.includes()` — it matched "ios" inside "Studios" and "vite"
  inside "invite", and scored HTML attribute values.
- **Scoring runs on `job.searchText`**, which is stripped, lowercased
  `title + description`. Title-only checks use `job.titleLower`.
- **Dedup identity is `company + normalized title`**, deliberately
  source-independent and URL-independent. Hashing the URL collapsed nothing:
  3,514 postings produced 3,514 IDs.
- **Regexes with a trailing `\b` after punctuation silently never match.**
  `/\bc\+\+\b/` let "Software Engineer - C++" through with a score of 68. Write
  `/\bc\+\+/`.

## Scoring model

| Component | Weight | Notes |
|---|---|---|
| role | 26 | Tier-1 title = full marks. Tier-2 = 40% + description evidence. |
| skills | 24 | From `RESUME_SKILLS`, normalised against `SKILL_SATURATION`. |
| | | Re-check `SKILL_SATURATION` when adding or removing skills — it is a fixed ceiling, not a share of the pool. |
| location | 22 | See classes below. |
| seniority | 15 | ⅔ title band, ⅓ stated YOE. |
| domain | 8 | Best-matching résumé domain. |
| recency | 5 | |

Penalties (adjacent discipline, off-stack framework, legacy stack) are added on
top and clamped at `MAX_PENALTY`.

**Frontend evidence is weighted, not counted.** `FRONTEND_STRONG` (react,
redux, design system, ssr…) counts 1.0; `FRONTEND_WEAK` (rest api, browser,
graphql, typescript…) counts 0.5. Weak markers appear in backend postings too —
a flat count let a Go/Kafka role clear the gate on "REST API" and "browser".

**Location classes**, for a candidate in Gurgaon — the split is "do I have to
relocate?":

| Class | Fit | Meaning |
|---|---|---|
| `india-preferred` | 1.00 | Delhi NCR — home metro |
| `remote-open` | 0.95 | Remote, open to India (incl. "Remote — India") |
| `india-other` | 0.80 | Another Indian city — relocation |
| `remote-unspecified` | 0.60 | Bare "Remote", no region stated |
| `unknown` | 0.45 | Source gave no location |
| `remote-restricted` | 0.15 | Remote but fenced to another region |
| `onsite-foreign` | 0.05 | Physical office abroad |

The first three are `ELIGIBLE_CLASSES` in `ranking/select.ts` and compete for
the `RESERVE_INDIA_SLOTS` reserved digest slots.

## AI matching (optional)

Set `OPENAI_API_KEY` and `AIMatcher` replaces the deterministic scorer's
role/skills/domain components. **It is hybrid on purpose**: the model owns
`AI_JUDGED_WEIGHT` (58 of 100 points) and seniority, location, recency and
penalties stay deterministic. An earlier version let the model's number replace
the *entire* score, which silently discarded every India-eligibility and
experience-band rule the moment the key was set. Falls back to fully
deterministic on any API error. The prompt is generated from `resume.ts`.

## Source gotchas

Each source is a `JobSource` in `src/sources/`, fetched in parallel via
`Promise.allSettled` so one dead board cannot take down a run.

- **Greenhouse / Lever / Ashby** have no cross-company search API — coverage is
  exactly the slugs in `config/companies.ts`. Their date field is a
  *last-modified* timestamp on every open requisition, not a posted date, which
  is why `MAX_JOB_AGE_HOURS` defaults to 30 days. A 48h window discarded 65% of
  the corpus for no benefit; the DB already guarantees one e-mail per job.
- **Himalayas** ignores `q=` entirely (searching "react frontend" returns fire
  alarm technicians), caps `limit` at 20 server-side so paging is the only
  lever, and frequently returns the literal string `"name"` as `companyName` —
  derive from `companySlug` instead, or dedup collapses unrelated companies.
- **SmartRecruiters** is the only source with an authoritative
  `location.country`, which is why it carries India coverage. Two-step API
  (list, then one detail request per posting), so titles are pre-screened with
  `titleIsPlausible`.
- **RemoteOK** currently returns 404. Failures are logged, not fatal.
- Verify a slug before adding it — stale lists have been a recurring problem
  (27 of 51 Greenhouse slugs and ~all 30 Lever slugs once 404'd, so Lever
  contributed literally zero jobs on every run):
  ```bash
  curl -sI https://boards-api.greenhouse.io/v1/boards/<slug>/jobs
  curl -sI https://api.lever.co/v0/postings/<slug>?mode=json
  curl -sI https://api.ashbyhq.com/posting-api/job-board/<slug>
  curl -s 'https://api.smartrecruiters.com/v1/companies/<Id>/postings?limit=1'
  ```

## Environment variables

| Var | Default | Notes |
|---|---|---|
| `RESEND_API_KEY` | — | Required for a real send |
| `ALERT_EMAIL_TO` / `_FROM` | — | Required for a real send |
| `DATABASE_PATH` | `./data/jobs.db` | |
| `OPENAI_API_KEY` | unset | Enables the hybrid AI matcher |
| `DRY_RUN` | `false` | |
| `MIN_SCORE_TO_SEND` | `50` | **Recalibrate after any weight change** |
| `MAX_JOBS_PER_EMAIL` | `25` | Overflow is deferred, not discarded |
| `MAX_JOBS_PER_COMPANY` | `3` | |
| `RESERVE_INDIA_SLOTS` | `8` | |
| `MAX_JOB_AGE_HOURS` | `720` | Safety net, not a relevance gate |
| `HIMALAYAS_PAGES` | `75` | Widest net; main source of India roles |
| `DEBUG` | `false` | Logs every filter rejection with its reason |

Defaults live in both `src/index.ts` and
`.github/workflows/daily-job-alert.yml` — **change both.**

## Database

Single SQLite table, migrated by version in `database/migrations.ts`.
Persisted between Actions runs as a workflow artifact (downloaded at the start,
uploaded with `if: always()`).

Suppression is keyed on **`sent_at IS NOT NULL`**, not on mere presence. An
earlier version excluded anything ever *seen*, so a job that scored below
threshold on its first sighting was buried permanently. Sent rows are kept 120
days, unsent sightings 45.

## Adding a job source

1. Implement `JobSource` in `src/sources/`, mapping to `Job` with `id: ''`
   (the deduplicator assigns IDs).
2. Prefer `utils/fetchJson.ts` — it has timeouts, bounded retries on
   429/5xx/network errors, and returns `NOT_FOUND` for 404 so a dead slug is
   skipped rather than retried.
3. Register it in `sources/JobSource.ts`.
4. Add a fixture test to `tests/sources.test.ts`.
5. If the source exposes structured location or seniority data, populate
   `locationRestrictions` / `seniorityHints` — the normalizer trusts those over
   parsing a free-text label like `"Remote — Bengaluru, KA, IN"`.

## Conventions

- ESM: imports use `.js` extensions even for `.ts` sources.
- `strict` + `noUncheckedIndexedAccess`. Optional properties are set
  conditionally: `...(x ? { k: x } : {})`.
- Comments explain **why a rule exists**, usually naming the concrete posting
  that broke without it. Keep that style — it is what makes the reject lists
  auditable instead of arbitrary.
- No linter configured; match surrounding style.

## Known gaps

- **NCR coverage is thin.** A live run scored 0 `india-preferred` jobs: the
  `companies.ts` lists are mostly US-based, and India-heavy NCR employers
  (Zomato, Paytm, MakeMyTrip, Urban Company, PolicyBazaar, Delhivery) are not
  in them. The scoring now prefers NCR correctly, but there is little for it to
  prefer. Adding boards is the fix, not tuning.
- `better-sqlite3`'s native binding is built per Node ABI. On Node 24 locally
  it fails to load (`pnpm jobs:run` / `jobs:search` throw at `openDb`); CI uses
  Node 22. `pnpm test` and `pnpm typecheck` are unaffected — they never open
  the DB. Rebuild with `pnpm rebuild better-sqlite3` if you need a local run.
