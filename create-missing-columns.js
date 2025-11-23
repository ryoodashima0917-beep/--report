// create-missing-columns.js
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
  const info = db.prepare(`PRAGMA table_info(${table});`).all();
  return info.some(r => r.name === column);
}

if (!tableExists('players')) {
  console.log('Creating players table');
  db.exec("CREATE TABLE IF NOT EXISTS players (discord_id TEXT PRIMARY KEY);");
}

if (!columnExists('players', 'score')) {
  console.log('Adding players.score');
  db.exec("ALTER TABLE players ADD COLUMN score INTEGER DEFAULT 0;");
} else console.log('players.score exists');

if (!columnExists('players', 'last_given_date')) {
  console.log('Adding players.last_given_date');
  db.exec("ALTER TABLE players ADD COLUMN last_given_date TEXT;");
} else console.log('players.last_given_date exists');

if (!tableExists('users')) {
  console.log('Creating users table for compatibility');
  db.exec("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY);");
}

if (!columnExists('users', 'score')) {
  console.log('Adding users.score');
  db.exec("ALTER TABLE users ADD COLUMN score INTEGER DEFAULT 0;");
} else console.log('users.score exists');

if (!columnExists('users', 'last_given_date')) {
  console.log('Adding users.last_given_date');
  db.exec("ALTER TABLE users ADD COLUMN last_given_date TEXT;");
} else console.log('users.last_given_date exists');

console.log('Schema ensure done');
db.close();