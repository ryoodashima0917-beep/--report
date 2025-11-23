// ensure-updated-at.js
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DB_FILE = process.env.DB_FILE || path.resolve(__dirname, 'data.sqlite3');
if (!fs.existsSync(DB_FILE)) {
  console.error('DB file not found:', DB_FILE);
  process.exit(1);
}

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');

function tableExists(name) {
  return !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name);
}
function columnExists(table, column) {
  try {
    const info = db.prepare(`PRAGMA table_info(${table});`).all();
    return info.some(r => r.name === column);
  } catch (e) {
    return false;
  }
}

if (!tableExists('players')) {
  console.log('players table not found — creating minimal players table');
  db.exec("CREATE TABLE IF NOT EXISTS players (discord_id TEXT PRIMARY KEY);");
}

if (!columnExists('players', 'updated_at')) {
  console.log('Adding players.updated_at');
  db.exec("ALTER TABLE players ADD COLUMN updated_at TEXT DEFAULT (datetime('now'));");
} else {
  console.log('players.updated_at exists');
}

if (!tableExists('users')) {
  console.log('users table not found — creating minimal users table');
  db.exec("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY);");
}

if (!columnExists('users', 'updated_at')) {
  console.log('Adding users.updated_at');
  db.exec("ALTER TABLE users ADD COLUMN updated_at TEXT DEFAULT (datetime('now'));");
} else {
  console.log('users.updated_at exists');
}

console.log('ensure-updated-at finished');
db.close();