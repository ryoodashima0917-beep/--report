// fix-daily-checks.js
const Database = require('better-sqlite3');
const path = require('path');
const db = new Database(path.resolve(__dirname, 'data.sqlite3'));

db.exec(`
DROP TABLE IF EXISTS daily_checks;

CREATE TABLE IF NOT EXISTS daily_checks (
  guild_id   TEXT,
  message_id TEXT,
  user_id    TEXT,
  date       TEXT,
  PRIMARY KEY (message_id, user_id, date)
);
`);

console.log('daily_checks table recreated with proper PRIMARY KEY.');
db.close();