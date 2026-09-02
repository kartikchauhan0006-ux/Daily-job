import type { RankedJob, RunStats } from '../types.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function scoreBadgeColor(score: number): string {
  if (score >= 70) return '#16a34a'; // green-700
  if (score >= 50) return '#d97706'; // amber-600
  return '#6b7280';                  // gray-500
}

function relativeDate(date: Date | undefined): string {
  if (!date) return '';
  const diffMs = Date.now() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Posted today';
  if (diffDays === 1) return 'Posted yesterday';
  return `Posted ${diffDays} days ago`;
}

function skillPills(skills: string[]): string {
  if (skills.length === 0) return '';
  const pills = skills
    .slice(0, 8)
    .map(
      (s) =>
        `<span style="display:inline-block;background:#dbeafe;color:#1e40af;font-size:11px;font-weight:600;padding:3px 8px;border-radius:4px;margin:2px 2px 2px 0;">${escHtml(s)}</span>`,
    )
    .join('');
  return `<div style="margin-top:10px;">${pills}</div>`;
}

function reasonsList(reasons: string[]): string {
  if (reasons.length === 0) return '';
  const items = reasons
    .slice(0, 4)
    .map((r) => `<li style="margin:3px 0;font-size:13px;color:#374151;">${escHtml(r)}</li>`)
    .join('');
  return `<ul style="margin:8px 0 0;padding-left:18px;">${items}</ul>`;
}

// ── Job card ──────────────────────────────────────────────────────────────────

function renderJobCard(job: RankedJob): string {
  const badgeColor = scoreBadgeColor(job.matchScore);
  const posted = relativeDate(job.postedAt);
  const metaParts: string[] = [];
  if (job.location) metaParts.push(escHtml(job.location));
  if (posted) metaParts.push(posted);
  metaParts.push(escHtml(job.source));
  // Surface the location verdict rather than making the reader infer it from a
  // free-text label like "Remote — Bengaluru, KA, IN".
  if (job.locationClass === 'india-preferred') {
    metaParts.push('<span style="color:#15803d;font-weight:600;">Delhi NCR</span>');
  } else if (job.locationClass === 'india-other') {
    metaParts.push('<span style="color:#a16207;">in India, relocation</span>');
  } else if (job.locationClass === 'remote-restricted' || job.locationClass === 'onsite-foreign') {
    metaParts.push('<span style="color:#b45309;">may not be open to India</span>');
  }

  return `
<table width="100%" cellpadding="0" cellspacing="0" role="presentation"
  style="border:1px solid #e5e7eb;border-radius:10px;margin-bottom:20px;background:#ffffff;overflow:hidden;">
  <tr>
    <td style="padding:20px 24px;">
      <!-- Score + Title row -->
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
        <tr>
          <td width="54" style="vertical-align:top;padding-right:14px;">
            <div style="background:${badgeColor};color:#ffffff;font-size:18px;font-weight:800;
              width:50px;height:50px;border-radius:8px;text-align:center;line-height:50px;
              font-family:system-ui,sans-serif;">${job.matchScore}</div>
          </td>
          <td style="vertical-align:top;">
            <h3 style="margin:0 0 3px;font-size:16px;font-weight:700;color:#111827;
              font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">${escHtml(job.title)}</h3>
            <p style="margin:0;font-size:14px;font-weight:600;color:#6b7280;">${escHtml(job.company)}</p>
          </td>
        </tr>
      </table>
      <!-- Meta -->
      <p style="margin:10px 0 0;font-size:12px;color:#9ca3af;">${metaParts.join(' &nbsp;·&nbsp; ')}</p>
      <!-- Matched skills -->
      ${skillPills(job.matchedSkills)}
      <!-- Match reasons -->
      ${reasonsList(job.reasons)}
      <!-- CTA -->
      <table cellpadding="0" cellspacing="0" role="presentation" style="margin-top:16px;">
        <tr>
          <td style="background:#2563eb;border-radius:6px;">
            <a href="${escHtml(job.url)}" target="_blank" rel="noopener noreferrer"
              style="display:inline-block;padding:9px 20px;color:#ffffff;font-size:14px;
              font-weight:600;text-decoration:none;font-family:system-ui,sans-serif;">
              View Job &rarr;
            </a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}

// ── Main template ─────────────────────────────────────────────────────────────

export function buildEmailHtml(jobs: RankedJob[], stats: RunStats): string {
  const date = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

  const statsText = [
    `Fetched: <strong>${stats.totalFetched}</strong>`,
    `Relevant: <strong>${stats.afterFilter}</strong>`,
    `New: <strong>${stats.afterDedup}</strong>`,
    `Qualified: <strong>${stats.qualified}</strong>`,
    `In this email: <strong>${stats.sent}</strong>`,
  ].join('&ensp;&bull;&ensp;');

  // Surface the deferred overflow so a capped digest never looks like the
  // full set of matches.
  const heldBack = Math.max(0, stats.qualified - stats.sent);
  const overflowHtml =
    heldBack > 0
      ? `<p style="margin:0 0 18px;font-size:13px;color:#6b7280;">
           ${heldBack} more job${heldBack === 1 ? '' : 's'} also matched and will
           carry over to a future digest.
         </p>`
      : '';

  const sourceLine = Object.entries(stats.bySource)
    .sort((a, b) => b[1] - a[1])
    .map(([src, n]) => `${escHtml(src)} ${n}`)
    .join(' &bull; ');

  const jobsHtml =
    jobs.length > 0
      ? `<h2 style="margin:0 0 20px;font-size:18px;font-weight:700;color:#111827;">
           ${jobs.length} New Matching Jobs
         </h2>
         ${overflowHtml}
         ${jobs.map(renderJobCard).join('')}`
      : `<p style="text-align:center;color:#6b7280;font-size:16px;padding:40px 0;">
           No new matching jobs were found today.
         </p>`;

  const errorsHtml =
    stats.errors.length > 0
      ? `<p style="margin:8px 0 0;font-size:12px;color:#dc2626;">
           Errors: ${stats.errors.map(escHtml).join(', ')}
         </p>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>Daily Frontend Job Alert</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" role="presentation">
  <tr>
    <td align="center" style="padding:28px 16px;">
      <table width="640" cellpadding="0" cellspacing="0" role="presentation"
        style="max-width:640px;width:100%;background:#ffffff;border-radius:14px;
        overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.07);">

        <!-- HEADER -->
        <tr>
          <td style="background:#0f172a;padding:32px 40px;">
            <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:800;
              letter-spacing:-0.5px;">Daily Frontend Job Alert</h1>
            <p style="margin:6px 0 0;color:#94a3b8;font-size:14px;">${date}</p>
          </td>
        </tr>

        <!-- STATS BAR -->
        <tr>
          <td style="background:#f8fafc;padding:14px 40px;border-bottom:1px solid #e5e7eb;">
            <p style="margin:0;font-size:13px;color:#6b7280;">${statsText}</p>
          </td>
        </tr>

        <!-- JOBS -->
        <tr>
          <td style="padding:28px 40px;">
            ${jobsHtml}
          </td>
        </tr>

        <!-- FOOTER -->
        <tr>
          <td style="padding:20px 40px;border-top:1px solid #e5e7eb;background:#f8fafc;">
            <p style="margin:0;font-size:12px;color:#9ca3af;">
              Generated ${new Date().toISOString()} &nbsp;&bull;&nbsp; Sources: ${sourceLine || 'none'}
            </p>
            ${errorsHtml}
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

export function buildSubjectLine(jobs: RankedJob[]): string {
  const date = new Date().toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
  if (jobs.length === 0) return `Job Alert: No new jobs today (${date})`;
  const topJob = jobs[0];
  const topLabel = topJob ? ` · Top: ${topJob.company} (${topJob.matchScore}pts)` : '';
  return `Job Alert: ${jobs.length} new frontend role${jobs.length === 1 ? '' : 's'} (${date})${topLabel}`;
}
