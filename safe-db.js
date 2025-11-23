// safe-db.js
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_FILE = process.env.DB_FILE || path.resolve(__dirname, 'data.sqlite3');
if (!fs.existsSync(DB_FILE)) throw new Error(`${DB_FILE} not found`);

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');

function columnExists(table, column) {
  try {
    const info = db.prepare(`PRAGMA table_info(${table});`).all();
    return info.some(r => r.name === column);
  } catch (e) {
    return false;
  }
}

function safePrepare(sql) {
  return db.prepare(sql);
}

module.exports = { db, columnExists, safePrepare };