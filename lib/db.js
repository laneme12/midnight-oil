// lib/db.js — Local-first SQLite storage (Node's built-in node:sqlite).
// One file, midnight-oil.db, in the project folder. Nothing leaves the machine.

const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { PRESETS } = require('./patterns');

const DB_PATH = path.join(__dirname, '..', 'midnight-oil.db');

function openDb(dbPath = DB_PATH) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS patterns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      blocks_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  return db;
}

// Demo seed: Maya R., an ICU nurse on the Panama (2-2-3) schedule.
// Seeded once, on first run, when the tables are empty.
const DEMO_USER = { name: 'Maya R.', role: 'ICU nurse' };
const DEMO_PATTERN_NAME = 'Panama (2-2-3)';

function seedDemo(db) {
  const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (userCount > 0) return null; // already seeded
  const panama = PRESETS.panama;
  const user = db
    .prepare('INSERT INTO users (name, role) VALUES (?, ?)')
    .run(DEMO_USER.name, DEMO_USER.role);
  db.prepare('INSERT INTO patterns (user_id, name, start_date, blocks_json) VALUES (?, ?, ?, ?)').run(
    user.lastInsertRowid,
    DEMO_PATTERN_NAME,
    panama.startDate,
    JSON.stringify(panama.blocks),
  );
  return { userId: user.lastInsertRowid, name: DEMO_USER.name, role: DEMO_USER.role };
}

function getActivePattern(db) {
  const row = db
    .prepare(
      `SELECT p.id, p.user_id AS userId, p.name, p.start_date AS startDate, p.blocks_json AS blocksJson,
              u.name AS userName, u.role AS userRole
       FROM patterns p JOIN users u ON u.id = p.user_id
       WHERE p.is_active = 1 ORDER BY p.id LIMIT 1`,
    )
    .get();
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    userName: row.userName,
    userRole: row.userRole,
    name: row.name,
    startDate: row.startDate,
    blocks: JSON.parse(row.blocksJson),
  };
}

module.exports = { openDb, seedDemo, getActivePattern, DEMO_USER, DEMO_PATTERN_NAME, DB_PATH };
