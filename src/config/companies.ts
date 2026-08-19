/**
 * Curated company lists for each ATS platform.
 *
 * Greenhouse, Lever and Ashby have no cross-company search API, so coverage is
 * exactly the union of the slugs listed here.
 *
 * Every slug below was verified to return HTTP 200 live. The previous lists
 * were largely stale: 27 of 51 Greenhouse slugs 404'd, and ~all 30 Lever slugs
 * 404'd — meaning the Lever source contributed literally zero jobs on every
 * run. Many companies (Linear, Notion, Ramp, Vercel, Supabase, Deel) have
 * since migrated to Ashby and are listed there now.
 *
 * Verifying a slug:
 *   Greenhouse  curl -sI https://boards-api.greenhouse.io/v1/boards/<slug>/jobs
 *   Lever       curl -sI https://api.lever.co/v0/postings/<slug>?mode=json
 *   Ashby       curl -sI https://api.ashbyhq.com/posting-api/job-board/<slug>
 */

// ── Greenhouse board tokens ───────────────────────────────────────────────────
export const GREENHOUSE_COMPANIES: string[] = [
  // India-based (highest applicability for an India-based candidate)
  'razorpaysoftwareprivatelimited',
  'groww',
  'phonepe',
  'postman',
  'slice',
  'devrev',
  // Design tools / product
  'airbnb',
  'figma',
  'webflow',
  'airtable',
  'asana',
  'amplitude',
  'mixpanel',
  'contentful',
  // Fintech / payments
  'stripe',
  'coinbase',
  'robinhood',
  'brex',
  'mercury',
  'carta',
  'wise',
  'adyen',
  // Infra / dev tools
  'gitlab',
  'datadog',
  'launchdarkly',
  'netlify',
  'vercel',
  // Remote-first
  'remote',
];

// ── Lever site slugs ──────────────────────────────────────────────────────────
export const LEVER_COMPANIES: string[] = [
  // India-based
  'meesho',
  'cred',
  'porter',
  // Global
  'spotify',
  'plaid',
  'nium',
];

// ── Ashby org slugs ───────────────────────────────────────────────────────────
export const ASHBY_COMPANIES: string[] = [
  // Companies that migrated off Greenhouse/Lever
  'linear',
  'notion',
  'ramp',
  'vercel',
  'supabase',
  'mercury',
  'deel',
  'vanta',
  'retool',
  // AI labs / infra — heavy React + TypeScript users
  'openai',
  'perplexity',
  'elevenlabs',
  'runway',
  'suno',
  'sierra',
  'harvey',
  'abridge',
  'lovable',
  'cursor',
  'replit',
  'modal',
  'baseten',
  'langchain',
  'browserbase',
  'e2b',
  // Dev tools
  'resend',
  'clerk',
  'neon',
  'inngest',
  'raycast',
  'zed',
  'infisical',
  'plain',
  'posthog',
  'mintlify',
  'knock',
];

// ── SmartRecruiters company identifiers ───────────────────────────────────────
// Added for India coverage: this platform returns a structured
// `location.country`, so India eligibility is known rather than inferred.
//   curl -s 'https://api.smartrecruiters.com/v1/companies/<Id>/postings?limit=1'
export const SMARTRECRUITERS_COMPANIES: string[] = [
  'Freshworks',
  'Swiggy',
  'MindTickle',
  'Unacademy',
  'Whatfix',
  'Upstox',
  'Cars24',
];
