import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { runMigrations } from './migrations.js';
import { logger } from '../utils/logger.js';
import type { RankedJob } from '../types.js';

/** Sent jobs are remembered this long, so an open role is never re-sent. */
const SENT_RETENTION_DAYS = 120;
/** Unsent sightings are bookkeeping only — discard them sooner. */
const SEEN_RETENTION_DAYS = 45;

function getDbPath(): string {
  return process.env['DATABASE_PATH'] ?? path.join(process.cwd(), 'data', 'jobs.db');
}

export function openDb(): Database.Database {
  const dbPath = getDbPath();
  const dbDir = path.dirname(dbPath);

  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  logger.debug('Opening database at %s', dbPath);
  const db = new Database(dbPath);

  // WAL mode improves reliability when the file is uploaded/downloaded as an artifact
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  runMigrations(db);
  return db;
}

// ── Query functions ───────────────────────────────────────────────────────────

export function jobExists(db: Database.Database, id: string): boolean {
  const row = db.prepare('SELECT 1 FROM jobs WHERE id = ?').get(id);
  return row !== undefined;
}

/**
 * IDs of jobs that were actually emailed.
 *
 * The deduplicator used to suppress any job present in the table at all, so a
 * job that scored below the threshold, or that ranked outside the per-email
 * cap, was written to the DB on its first sighting and never reconsidered.
 * Suppression is now keyed on `sent_at`, so only genuinely delivered jobs are
 * excluded and everything else stays eligible.
 */
export function sentJobIds(db: Database.Database): Set<string> {
  const rows = db.prepare('SELECT id FROM jobs WHERE sent_at IS NOT NULL').all() as Array<{ id: string }>;
  return new Set(rows.map((r) => r.id));
}

export function upsertJob(db: Database.Database, job: RankedJob): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO jobs (id, title, company, location, url, source, posted_at, first_seen_at, match_score, times_seen, sent_at)
    VALUES (@id, @title, @company, @location, @url, @source, @posted_at, @first_seen_at, @match_score, 1, NULL)
    ON CONFLICT(id) DO UPDATE SET
      match_score = excluded.match_score,
      -- Keep the freshest URL/location; a re-listed role often moves.
      url         = excluded.url,
      location    = excluded.location,
      times_seen  = times_seen + 1
  `).run({
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    url: job.url,
    source: job.source,
    posted_at: job.postedAt ? job.postedAt.toISOString() : null,
    first_seen_at: now,
    match_score: job.matchScore,
  });
}

export function markSent(db: Database.Database, ids: string[]): void {
  if (ids.length === 0) return;
  const sentAt = new Date().toISOString();
  const stmt = db.prepare('UPDATE jobs SET sent_at = ? WHERE id = ?');
  const runAll = db.transaction((jobIds: string[]) => {
    for (const id of jobIds) {
      stmt.run(sentAt, id);
    }
  });
  runAll(ids);
  logger.info('Marked %d jobs as sent', ids.length);
}

/**
 * Remove sent jobs older than 30 days to keep the DB file small.
 * This is safe because sent jobs are excluded from future emails anyway.
 */
/**
 * Keep the DB file small.
 *
 * Sent jobs are retained for SENT_RETENTION_DAYS — long enough that a
 * still-open role is not re-sent, but bounded. Unsent sightings are only
 * bookkeeping and can be discarded much sooner; they stay eligible either way.
 */
export function pruneOldJobs(db: Database.Database): void {
  const sentCutoff = new Date(Date.now() - SENT_RETENTION_DAYS * 86_400_000).toISOString();
  const seenCutoff = new Date(Date.now() - SEEN_RETENTION_DAYS * 86_400_000).toISOString();

  const sent = db
    .prepare(`DELETE FROM jobs WHERE sent_at IS NOT NULL AND sent_at < ?`)
    .run(sentCutoff);
  const seen = db
    .prepare(`DELETE FROM jobs WHERE sent_at IS NULL AND first_seen_at < ?`)
    .run(seenCutoff);

  if (sent.changes + seen.changes > 0) {
    logger.info('Pruned %d sent and %d unsent job records', sent.changes, seen.changes);
  }
}

/** Counts for the run summary. */
export function jobCounts(db: Database.Database): { total: number; sent: number } {
  const row = db
    .prepare(`SELECT COUNT(*) AS total, COUNT(sent_at) AS sent FROM jobs`)
    .get() as { total: number; sent: number };
  return row;
}
