// create-users.js
const Database = require('better-sqlite3');
const db = new Database('data.sqlite3');
db.exec("CREATE TABLE IF NOT EXISTS users (discord_id TEXT PRIMARY KEY);");
console.log('users テーブルを作成または既存を検出しました');
db.close();