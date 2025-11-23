// ensure-daily-tables.js
const Database = require('better-sqlite3');
const path = require('path');
const db = new Database(path.resolve(__dirname, 'data.sqlite3'));

db.exec(`
CREATE TABLE IF NOT EXISTS daily_messages (
  guild_id TEXT,
  channel_id TEXT,
  message_id TEXT PRIMARY KEY,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS daily_checks (
  guild_id TEXT,
  message_id TEXT,
  user_id TEXT,
  date TEXT,
  PRIMARY KEY (message_id, user_id, date)
);
`);

console.log('Ensured daily_messages and daily_checks tables exist.');
db.close();