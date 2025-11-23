// add_columns.js
const Database = require('better-sqlite3');
const dbPath = './data.sqlite3';
const db = new Database(dbPath);

function ensureColumnExists(table, column, type = 'TEXT') {
  const info = db.prepare(`PRAGMA table_info(${table});`).all();
  if (!info.some(c => c.name === column)) {
    console.log(`Adding missing column ${column} to ${table}`);
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type};`);
  } else {
    console.log(`Column ${column} already exists on ${table}`);
  }
}

try {
  // Ensure table exists first (in case it was removed)
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      discord_id TEXT PRIMARY KEY
    );
  `);

  // Add expected columns safely
  ensureColumnExists('players', 'discord_tag', 'TEXT');
  ensureColumnExists('players', 'player_name', 'TEXT');
  ensureColumnExists('players', 'nickname', 'TEXT');
  ensureColumnExists('players', 'updated_at', 'TEXT');

  console.log('All checks done.');
} catch (err) {
  console.error('Error ensuring columns:', err);
  process.exitCode = 1;
} finally {
  db.close();
}