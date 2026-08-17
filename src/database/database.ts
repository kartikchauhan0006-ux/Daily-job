import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { runMigrations } from './migrations.js';
import { logger } from '../utils/logger.js';
import type { RankedJob } from '../types.js';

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

export function upsertJob(db: Database.Database, job: RankedJob): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO jobs (id, title, company, location, url, source, posted_at, first_seen_at, match_score, sent_at)
    VALUES (@id, @title, @company, @location, @url, @source, @posted_at, @first_seen_at, @match_score, NULL)
    ON CONFLICT(id) DO UPDATE SET
      match_score = excluded.match_score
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
export function pruneOldJobs(db: Database.Database): void {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const result = db
    .prepare(`DELETE FROM jobs WHERE sent_at IS NOT NULL AND sent_at < ?`)
    .run(cutoff);
  if (result.changes > 0) {
    logger.info('Pruned %d old sent jobs from database', result.changes);
  }
}
