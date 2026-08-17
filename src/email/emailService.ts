import type { RankedJob, RunStats } from '../types.js';
import { buildEmailHtml, buildSubjectLine } from './emailTemplate.js';
import { logger } from '../utils/logger.js';

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val) throw new Error(`Required environment variable ${name} is not set`);
  return val;
}

/**
 * Send the daily digest email via Resend.
 *
 * Throws if the send fails — the caller (index.ts) uses this to decide
 * whether to call markSent(). Jobs are only marked sent after a confirmed delivery.
 */
export async function sendDigestEmail(jobs: RankedJob[], stats: RunStats): Promise<void> {
  const apiKey = requireEnv('RESEND_API_KEY');
  const to = requireEnv('ALERT_EMAIL_TO');
  const from = process.env['ALERT_EMAIL_FROM'] ?? 'Job Alert Bot <onboarding@resend.dev>';

  const html = buildEmailHtml(jobs, stats);
  const subject = buildSubjectLine(jobs);

  logger.info('Sending email to %s — subject: %s', to, subject);

  const { Resend } = await import('resend');
  const resend = new Resend(apiKey);

  const { data, error } = await resend.emails.send({ from, to, subject, html });

  if (error) {
    throw new Error(`Resend error: ${error.message ?? JSON.stringify(error)}`);
  }

  logger.info('Email sent successfully (id: %s)', data?.id ?? 'unknown');
}

// ── CLI: pnpm email:test ──────────────────────────────────────────────────────

async function sendTestEmail(): Promise<void> {
  logger.info('Sending test email…');

  const syntheticJob: RankedJob = {
    id: 'test-id-000',
    title: 'Senior Frontend Engineer',
    company: 'Acme Corp',
    location: 'Bangalore, India (Remote)',
    description: 'We need a React and TypeScript expert with 4-6 years of experience.',
    url: 'https://example.com/jobs/frontend-engineer',
    source: 'test',
    postedAt: new Date(),
    matchScore: 88,
    matchedSkills: ['react', 'typescript', 'next.js'],
    reasons: [
      'Strong React requirement',
      'TypeScript experience valued',
      'Remote-friendly role',
    ],
  };

  const stats: RunStats = {
    totalFetched: 1,
    afterFreshness: 1,
    afterFilter: 1,
    afterDedup: 1,
    afterScore: 1,
    sent: 1,
    errors: [],
  };

  await sendDigestEmail([syntheticJob], stats);
  logger.info('Test email sent.');
}

// When this file is run directly (pnpm email:test), send a test email
const isDirectRun =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('emailService.ts') || process.argv[1].endsWith('emailService.js'));

if (isDirectRun && process.argv.includes('--test')) {
  sendTestEmail().catch((err: unknown) => {
    logger.error('Test email failed:', err);
    process.exit(1);
  });
}
