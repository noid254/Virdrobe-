/**
 * SQLite connection (Node's built-in node:sqlite, no extra packages).
 * Lives on a persistent disk at DATA_DIR/virdrobe.sqlite. WAL mode, FULL sync:
 * a committed credit change survives a power cut.
 */
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export const dataDir = () => process.env.DATA_DIR || path.resolve(process.cwd(), 'data');

let handle: DatabaseSync | null = null;
let openedFor = '';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS try_ons(id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, json TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS listings(
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  in_stock INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS listings_seller ON listings(seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS listings_feed ON listings(in_stock, created_at DESC);

-- Append-only money ledger. The CHECK makes a negative balance impossible even if code is wrong.
CREATE TABLE IF NOT EXISTS credit_ledger(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK(balance_after >= 0),
  type TEXT NOT NULL,
  ref TEXT,
  note TEXT NOT NULL DEFAULT '',
  shopper_id TEXT,
  garment_title TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS credit_ref ON credit_ledger(seller_id, type, ref) WHERE ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS credit_seller ON credit_ledger(seller_id, id DESC);

CREATE TABLE IF NOT EXISTS wardrobe_purchases(
  ref TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  slots INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export function db(): DatabaseSync {
  const dir = dataDir();
  if (handle && openedFor === dir) return handle;
  closeDb();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const d = new DatabaseSync(path.join(dir, 'virdrobe.sqlite'));
  d.exec('PRAGMA journal_mode = WAL;');
  d.exec('PRAGMA synchronous = FULL;');
  d.exec('PRAGMA foreign_keys = ON;');
  d.exec('PRAGMA busy_timeout = 5000;');
  d.exec(SCHEMA);
  handle = d;
  openedFor = dir;
  return d;
}

export function closeDb() {
  if (handle) {
    try {
      handle.close();
    } catch {
      /* already closed */
    }
  }
  handle = null;
  openedFor = '';
}

export function metaGet(key: string): string | null {
  const r = db().prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
  return r ? r.value : null;
}

export function metaSet(key: string, value: string) {
  db()
    .prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value);
}

let txDepth = 0;

/** Run fn inside one transaction; rolls back on any error. Nested calls join the outer transaction. */
export function tx<T>(fn: () => T): T {
  if (txDepth > 0) return fn();
  const d = db();
  d.exec('BEGIN IMMEDIATE');
  txDepth++;
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (e) {
    try {
      d.exec('ROLLBACK');
    } catch {
      /* nothing to roll back */
    }
    throw e;
  } finally {
    txDepth--;
  }
}
