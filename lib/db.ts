import {log} from './log.ts'
import honker from '@russellthehippo/honker-node'
import config from '../config.ts'

const {open} = honker

// Schema for the seeder's own tables. The _honker_* tables (queues, scheduler,
// streams, notifications, locks, rate limits, results) are managed by honker
// itself and created lazily on first use of db.queue() / db.scheduler() / etc.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS seeder_metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS communities (
    community_key TEXT PRIMARY KEY,
    address TEXT,
    public_key TEXT,
    data TEXT NOT NULL,
    discovered_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS community_pins (
    community_key TEXT NOT NULL,
    cid TEXT NOT NULL,
    name TEXT,
    pinned_at INTEGER NOT NULL,
    PRIMARY KEY (community_key, cid)
  );

  CREATE INDEX IF NOT EXISTS community_pins_cid ON community_pins(cid);

  CREATE TABLE IF NOT EXISTS pending_pin_jobs (
    community_key TEXT NOT NULL,
    cid TEXT NOT NULL,
    job_id INTEGER NOT NULL UNIQUE,
    PRIMARY KEY (community_key, cid)
  );

  CREATE TABLE IF NOT EXISTS pubsub_routing_provides (
    community_key TEXT NOT NULL,
    cid TEXT NOT NULL,
    last_queued_at INTEGER NOT NULL,
    PRIMARY KEY (community_key, cid)
  );
`

const dbPath = config.db?.path || 'seeder.db'
log.db(`opening seeder database at ${dbPath}`)
const db = open(dbPath)

// SQLite supports multiple statements in one execute via the underlying driver,
// but honker's db.query takes one statement at a time. Split on `;` boundaries.
for (const statement of SCHEMA.split(';').map(s => s.trim()).filter(Boolean)) {
  db.query(statement)
}

// Snapshot retained owners before startup discovery changes the selection.
// Older workers could unpin their data when a co-owner dropped the same CID.
// Wait for a fresh update before restoring anything for a stopped community.
if (!db.query("SELECT 1 FROM seeder_metadata WHERE key = 'pin-jobs-adopted'").length) {
  db.query(`INSERT OR IGNORE INTO seeder_metadata (key, value)
    SELECT DISTINCT 'restore-pins:' || community_key, '1' FROM community_pins
    WHERE community_key NOT IN (SELECT community_key FROM communities)`)
}

export {db, dbPath}
export default db
