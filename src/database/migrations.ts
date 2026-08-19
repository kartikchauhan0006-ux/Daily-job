import type Database from 'better-sqlite3';
import { logger } from '../utils/logger.js';

interface Migration {
  version: number;
  up: (db: Database.Database) => void;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS jobs (
          id            TEXT PRIMARY KEY,
          title         TEXT NOT NULL,
          company       TEXT NOT NULL,
          location      TEXT NOT NULL,
          url           TEXT NOT NULL,
          source        TEXT NOT NULL,
          posted_at     TEXT,
          first_seen_at TEXT NOT NULL,
          match_score   INTEGER NOT NULL DEFAULT 0,
          sent_at       TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_jobs_sent_at ON jobs(sent_at);
        CREATE INDEX IF NOT EXISTS idx_jobs_score   ON jobs(match_score DESC);
        CREATE INDEX IF NOT EXISTS idx_jobs_source  ON jobs(source);

        CREATE TABLE IF NOT EXISTS schema_version (
          version INTEGER NOT NULL
        );
      `);
    },
  },
  {
    version: 2,
    up(db) {
      // `times_seen` records how often a still-open posting has been re-fetched.
      // Added because suppression moved from "ever seen" to "already sent", so
      // repeat sightings are now normal and worth tracking.
      const cols = db.prepare(`PRAGMA table_info(jobs)`).all() as Array<{ name: string }>;
      if (!cols.some((c) => c.name === 'times_seen')) {
        db.exec(`ALTER TABLE jobs ADD COLUMN times_seen INTEGER NOT NULL DEFAULT 1;`);
      }
      db.exec(`CREATE INDEX IF NOT EXISTS idx_jobs_first_seen ON jobs(first_seen_at);`);
    },
  },
];

export function runMigrations(db: Database.Database): void {
  // Ensure schema_version table exists for bootstrap
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER NOT NULL
    );
  `);

  const row = db.prepare('SELECT MAX(version) as v FROM schema_version').get() as
    | { v: number | null }
    | undefined;
  const currentVersion = row?.v ?? 0;

  const pending = MIGRATIONS.filter((m) => m.version > currentVersion);
  if (pending.length === 0) {
    logger.debug('Database schema is up to date (version %d)', currentVersion);
    return;
  }

  for (const migration of pending) {
    logger.info('Running database migration to version %d', migration.version);
    const run = db.transaction(() => {
      migration.up(db);
      db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(migration.version);
    });
    run();
    logger.info('Migration %d applied', migration.version);
  }
}
