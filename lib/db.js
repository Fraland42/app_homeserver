// SQLite layer via sql.js (pure WASM — no native build, runs anywhere Node
// runs). Schema is deliberately minimal in Stage 1 — just enough tables for
// Stages 6 (projects) and 7 (auth) to extend without rewrites. Migrations live
// as numbered SQL strings in MIGRATIONS and are append-only.
//
// Note: sql.js is in-memory; we persist to disk by writing the buffer back on
// every write transaction. For an idle self-hosted portal this is fine. If
// write throughput ever matters, swap the driver (better-sqlite3 on Linux)
// without touching callers — getDb() / run() / all() signatures stay.

import initSqlJs from 'sql.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db = null;
let dbPath = null;
let SQL = null;

/**
 * Open the database, run pending migrations, and write back to disk. Idempotent.
 */
export async function initDb() {
  if (db) return db;

  SQL = await initSqlJs();
  dbPath = process.env.DATABASE_FILE
    ? path.resolve(__dirname, '..', process.env.DATABASE_FILE)
    : path.resolve(__dirname, '..', 'data', 'exxy.db');

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  if (fs.existsSync(dbPath)) {
    db = new SQL.Database(fs.readFileSync(dbPath));
  } else {
    db = new SQL.Database();
  }

  applyMigrations();
  persist();
  console.log(`[exxy] sqlite ready at ${dbPath}`);
  return db;
}

/**
 * Return the live db handle. Throws if initDb() hasn't run — that's a
 * programmer error, not a runtime condition.
 */
export function getDb() {
  if (!db) throw new Error('db not initialized — call initDb() at boot');
  return db;
}

/** Persist the in-memory DB to disk. Called automatically after migrations. */
function persist() {
  if (!db || !dbPath) return;
  fs.writeFileSync(dbPath, Buffer.from(db.export()));
}

/**
 * Run a parameterized statement that mutates. Returns the number of rows
 * changed. Callers don't need to worry about persistence — it's automatic.
 *
 * @param {string} sql
 * @param {any[]} [params]
 * @returns {number}
 */
export function run(sql, params = []) {
  const stmt = getDb().prepare(sql);
  stmt.bind(params);
  stmt.step();
  stmt.free();
  persist();
  return getDb().getRowsModified();
}

/**
 * Run a parameterized SELECT and return all rows.
 *
 * @template T
 * @param {string} sql
 * @param {any[]} [params]
 * @returns {T[]}
 */
export function all(sql, params = []) {
  const stmt = getDb().prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

/**
 * Run a parameterized SELECT and return the first row, or undefined.
 *
 * @template T
 * @param {string} sql
 * @param {any[]} [params]
 * @returns {T|undefined}
 */
export function get(sql, params = []) {
  const rows = all(sql, params);
  return rows[0];
}

// --- migrations -----------------------------------------------------------

const MIGRATIONS = [
  // 001 — initial schema stub. Extended by Stages 6 (projects/library) and 7
  // (users/auth). Keep migrations append-only; never edit a shipped one.
  `
  CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    settings TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    tool TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_presets_user ON presets(user_id);
  CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
  `,

  // 002 — portal-wide settings (single namespace, no per-user scoping yet).
  // Same table works as a general-purpose config store for future needs.
  `
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );
  `,

  // 003 — presets were always per-tool, but migration 001 forgot the column.
  // Add `tool` here and index it. Existing rows get '' so list-presets works.
  `
  ALTER TABLE presets ADD COLUMN tool TEXT NOT NULL DEFAULT '';
  CREATE INDEX IF NOT EXISTS idx_presets_tool ON presets(tool);
  `,
];

function applyMigrations() {
  db.run(`CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY);`);
  const appliedRows = all('SELECT version FROM schema_version');
  const applied = new Set(appliedRows.map(r => r.version));

  for (let i = 0; i < MIGRATIONS.length; i++) {
    const version = i + 1;
    if (applied.has(version)) continue;
    db.run(MIGRATIONS[i]);
    db.run('INSERT INTO schema_version (version) VALUES (?)', [version]);
    console.log(`[exxy] migration ${version} applied`);
  }
}