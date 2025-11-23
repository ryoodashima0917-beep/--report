// show-schema.js
const Database = require('better-sqlite3');
const db = new Database('./data.sqlite3');
console.log('players schema:', db.prepare("PRAGMA table_info(players);").all());
console.log('users schema:', db.prepare("PRAGMA table_info(users);").all());
db.close();