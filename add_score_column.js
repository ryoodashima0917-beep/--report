// add_score_column.js
const Database = require('better-sqlite3');
const db = new Database('./data.sqlite3');

function ensureColumnExists(table, column, type='INTEGER') {
  const info = db.prepare(`PRAGMA table_info(${table});`).all();
  if (!info.some(c => c.name === column)) {
    console.log(`Adding missing column ${column} to ${table}`);
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type};`);
  } else {
    console.log(`Column ${column} already exists on ${table}`);
  }
}

try {
  ensureColumnExists('players', 'score', 'INTEGER');
  console.log('Done');
} catch (e) {
  console.error('Error:', e);
  process.exit(1);
} finally {
  db.close();
}