/**
 * Curated company lists for each ATS platform.
 *
 * Greenhouse and Lever require per-company queries using a slug/token.
 * Add more company slugs here to expand job coverage.
 *
 * To find a company's Greenhouse board token:
 *   Visit their careers page — the slug is usually in the URL:
 *   https://boards.greenhouse.io/{board_token}
 *
 * To find a company's Lever site slug:
 *   Visit https://jobs.lever.co/{site}
 *
 * To find an Ashby org slug:
 *   Visit https://jobs.ashbyhq.com/{org}
 */

// ── Greenhouse board tokens ───────────────────────────────────────────────────
export const GREENHOUSE_COMPANIES: string[] = [
  // Big Tech / Design Tools
  'airbnb',
  'figma',
  'notion',
  'linear',
  'vercel',
  'netlify',
  'canva',
  // Fintech / Payments
  'stripe',
  'coinbase',
  'robinhood',
  'plaid',
  'brex',
  'rippling',
  'mercury',
  'ramp',
  'deel',
  'carta',
  'wise',
  'klarna',
  'adyen',
  'checkout',
  // SaaS / Productivity
  'airtable',
  'asana',
  'miro',
  'retool',
  'segment',
  'mixpanel',
  'amplitude',
  'contentful',
  // Design / No-code
  'webflow',
  'framer',
  'invisionapp',
  // Infrastructure / Dev Tools
  'hashicorp',
  'datadog',
  'snyk',
  'sentry',
  'launchdarkly',
  'supabase',
  'benchling',
  'scale',
  'fly',
  'render',
  'novu',
  // Enterprise
  'gitlab',
  'atlassian',
  'zendesk',
  // HR / Remote Work
  'remote',
  // Indian tech companies using Greenhouse
  'swiggy',
  'meesho',
  'razorpaysoftwareprivatelimited',
  'postman',
];

// ── Lever site slugs ──────────────────────────────────────────────────────────
export const LEVER_COMPANIES: string[] = [
  // Streaming / Consumer
  'netflix',
  'reddit',
  'squarespace',
  'eventbrite',
  'duolingo',
  // Enterprise SaaS
  'hubspot',
  'zendesk',
  'twilio',
  'elastic',
  'grafana',
  'sourcegraph',
  'lattice',
  // Fintech
  'chime',
  'affirm',
  'opendoor',
  'faire',
  'gusto',
  // Dev Tools / Infrastructure
  'cloudflare',
  'dbt-labs',
  'deepgram',
  'sanity-io',
  'incident-io',
  '1password',
  'strongdm',
  // Product / Design
  'loom',
  'maze',
  'intercom',
  'attentive',
  'stytch',
  'lyft',
  // Additional global companies
  'netlify',
  'descript',
  'watershed',
  'vanta',
  'pilot',
  'merge',
  // Indian tech companies using Lever
  'zomato',
];

// ── Ashby org slugs ───────────────────────────────────────────────────────────
// Ashby is popular with YC-backed startups and modern dev-tool companies
export const ASHBY_COMPANIES: string[] = [
  'resend',
  'cal',
  'clerk',
  'neon',
  'trigger',
  'inngest',
  'unkey',
  'raycast',
  'cursor',
  'codeium',
  'zed',
  'turso',
  'tinybird',
  'infisical',
  'plain',
  'posthog',
  'mintlify',
  'knock',
  'baseten',
  'langchain',
];
