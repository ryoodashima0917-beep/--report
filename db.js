// db.js (修正版)
const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DB_FILE = process.env.DB_FILE || path.resolve(__dirname, 'data.sqlite3');
if (!fs.existsSync(DB_FILE)) {
  throw new Error(`${DB_FILE} が見つかりません。バックアップを確認してください`);
}

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');

// players テーブルが無ければ作成（既存環境を壊さない）
db.exec(`
CREATE TABLE IF NOT EXISTS players (
  discord_id TEXT PRIMARY KEY
);
`);

function columnExists(table, column) {
  const info = db.prepare(`PRAGMA table_info(${table});`).all();
  return info.some(r => r.name === column);
}

function ensureColumnExists(table, column, type = 'TEXT') {
  if (!columnExists(table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type};`);
  }
}

// 既定で使うカラムを確保（index.js 側と整合）
ensureColumnExists('players', 'discord_tag', 'TEXT');
ensureColumnExists('players', 'player_name', 'TEXT');
ensureColumnExists('players', 'nickname', 'TEXT');
ensureColumnExists('players', 'updated_at', 'TEXT');
ensureColumnExists('players', 'score', 'INTEGER');
ensureColumnExists('players', 'last_given_date', 'TEXT');

module.exports = db;