// check-daily.js
const Database = require('better-sqlite3');
const path = require('path');
const db = new Database(path.resolve(__dirname, 'data.sqlite3'));
const mid = process.argv[2]; // message id
if (!mid) { console.error('usage: node check-daily.js <MESSAGE_ID>'); process.exit(1); }
const dm = db.prepare('SELECT * FROM daily_messages WHERE message_id = ?').get(mid);
const checks = db.prepare('SELECT * FROM daily_checks WHERE message_id = ? ORDER BY date DESC').all(mid);
console.log('daily_message:', dm);
console.log('daily_checks (recent):', checks.slice(0,10));
db.close();