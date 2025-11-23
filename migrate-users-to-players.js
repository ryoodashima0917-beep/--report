// migrate-users-to-players.js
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
  const info = db.prepare(`PRAGMA table_info(${table})`).all();
  return info.some(r => r.name === column);
}

// Ensure players table exists
if (!tableExists('players')) {
  console.log('Creating players table');
  db.exec(`CREATE TABLE players (discord_id TEXT PRIMARY KEY);`);
} else {
  console.log('players exists');
}

// Ensure standard columns on players
if (!columnExists('players', 'score')) db.exec("ALTER TABLE players ADD COLUMN score INTEGER DEFAULT 0;");
if (!columnExists('players', 'last_given_date')) db.exec("ALTER TABLE players ADD COLUMN last_given_date TEXT;");
if (!columnExists('players', 'discord_tag')) db.exec("ALTER TABLE players ADD COLUMN discord_tag TEXT;");
if (!columnExists('players', 'player_name')) db.exec("ALTER TABLE players ADD COLUMN player_name TEXT;");
if (!columnExists('players', 'nickname')) db.exec("ALTER TABLE players ADD COLUMN nickname TEXT;");
if (!columnExists('players', 'updated_at')) db.exec("ALTER TABLE players ADD COLUMN updated_at TEXT;");

// If users table exists, migrate data
if (tableExists('users')) {
  console.log('users table found — migrating rows into players (non-destructive)');
  const rows = db.prepare('SELECT * FROM players').all();
  const insert = db.prepare(`INSERT OR IGNORE INTO players(discord_id, score, last_given_date, discord_tag) VALUES (?, ?, ?, ?)`);
  const update = db.prepare(`UPDATE players SET score = COALESCE(?, score), last_given_date = COALESCE(?, last_given_date) WHERE discord_id = ?`);
  const trx = db.transaction(() => {
    for (const r of rows) {
      // users schema may have discord_id, score, last_given_date
      const discord_id = r.discord_id || r.discord_id || null;
      if (!discord_id) continue;
      const score = typeof r.score !== 'undefined' ? r.score : (r.score || 0);
      const last = r.last_given_date || r.last_given || null;
      insert.run(discord_id, score, last, null);
      update.run(score, last, discord_id);
    }
  });
  trx();
  console.log('Migration FROM players -> players done. users table left intact for safety.');
} else {
  console.log('no users table present, skipping migration.');
}

db.close();
console.log('Migration script finished');